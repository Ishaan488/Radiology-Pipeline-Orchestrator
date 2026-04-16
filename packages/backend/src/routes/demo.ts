/**
 * Demo Trigger Routes
 *
 * POST /api/demo/trigger — Run pre-built demo scenarios.
 * GET  /api/demo/scenarios — List available scenarios.
 *
 * Scenarios:
 *   1. normal_flow        — Routine CT abdomen, full pipeline
 *   2. emergency_arrival  — STAT CT head, bumps queue, AI flags hemorrhage
 *   3. scanner_failure    — Scanner goes offline, affected cases redistributed
 *   4. workload_rebalance — Overloaded radiologist, worklist redistributed
 */

import { Router } from 'express';
import { db } from '../db/connection';
import { imagingOrders, patients, scanners, radiologists } from '../db/schema';
import { eq } from 'drizzle-orm';
import { orchestratorAgent } from '../agents/orchestrator';
import { a2aBroker } from '../a2a/broker';
import { sseManager } from '../sse/manager';
import { randomUUID } from 'crypto';

export const demoRouter = Router();

// ─── Scenario Definitions ─────────────────────────────────

interface DemoScenario {
  id: string;
  name: string;
  description: string;
  icon: string;
}

const SCENARIOS: DemoScenario[] = [
  {
    id: 'normal_flow',
    name: 'Normal Imaging Flow',
    description: 'Routine CT Abdomen order flows through the complete pipeline: intake validation → scan scheduling → AI triage → radiologist assignment.',
    icon: '🔄',
  },
  {
    id: 'emergency_arrival',
    name: 'Emergency Arrival',
    description: 'STAT CT Head order arrives from the ED. Routine cases are bumped from the queue. AI triage detects intracranial hemorrhage with high confidence.',
    icon: '🚨',
  },
  {
    id: 'scanner_failure',
    name: 'Scanner Failure',
    description: 'CT-1 goes offline unexpectedly. The Exception Agent detects the failure, notifies the supervisor, and redistributes affected cases to CT-2.',
    icon: '⚠️',
  },
  {
    id: 'workload_rebalance',
    name: 'Workload Rebalance',
    description: 'A radiologist becomes overloaded. The Worklist Agent detects the imbalance and redistributes pending studies to less busy colleagues.',
    icon: '⚖️',
  },
];

// ─── List Scenarios ───────────────────────────────────────

demoRouter.get('/api/demo/scenarios', (_req, res) => {
  res.json({ scenarios: SCENARIOS });
});

// ─── Trigger Scenario ─────────────────────────────────────

demoRouter.post('/api/demo/trigger', async (req, res) => {
  const { scenario } = req.body;

  if (!scenario) {
    res.status(400).json({ error: 'Missing "scenario" in request body', available: SCENARIOS.map(s => s.id) });
    return;
  }

  const found = SCENARIOS.find(s => s.id === scenario);
  if (!found) {
    res.status(400).json({ error: `Unknown scenario: ${scenario}`, available: SCENARIOS.map(s => s.id) });
    return;
  }

  console.log(`\n🎬 [DEMO] Triggering scenario: ${found.icon} ${found.name}`);
  sseManager.broadcastToAll('demo_started', { scenario: found });

  try {
    let result: any;

    switch (scenario) {
      case 'normal_flow':
        result = await runNormalFlow();
        break;
      case 'emergency_arrival':
        result = await runEmergencyArrival();
        break;
      case 'scanner_failure':
        result = await runScannerFailure();
        break;
      case 'workload_rebalance':
        result = await runWorkloadRebalance();
        break;
      default:
        res.status(400).json({ error: 'Unknown scenario' });
        return;
    }

    res.json({
      success: true,
      scenario: found,
      result,
    });
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    console.error(`❌ [DEMO] Scenario failed:`, msg);
    res.status(500).json({ error: msg, scenario: found });
  }
});

// ─── Scenario 1: Normal Imaging Flow ──────────────────────

async function runNormalFlow(): Promise<any> {
  // Pick a random pending order from seed data
  const orders = await db.select().from(imagingOrders).where(eq(imagingOrders.status, 'pending'));

  if (orders.length === 0) {
    // Create a fresh order if none are pending
    const pts = await db.select().from(patients);
    if (pts.length === 0) throw new Error('No patients in database. Run db:seed first.');

    const newOrder = await db.insert(imagingOrders).values({
      patientId: pts[0].id,
      orderingPhysician: 'Dr. Demo',
      modality: 'CT',
      bodyPart: 'Abdomen',
      clinicalIndication: 'Abdominal pain, rule out appendicitis',
      contrastRequired: 'yes',
      priority: 'routine',
      status: 'pending',
    }).returning();

    const workflowId = await orchestratorAgent.startWorkflow({
      type: 'imaging_order_placed',
      order_id: newOrder[0].id,
      modality: 'CT',
      body_part: 'Abdomen',
      priority: 'routine',
    });

    return { workflowId, order_id: newOrder[0].id, scenario: 'normal_flow' };
  }

  const order = orders[0];
  const workflowId = await orchestratorAgent.startWorkflow({
    type: 'imaging_order_placed',
    order_id: order.id,
    modality: order.modality,
    body_part: order.bodyPart,
    priority: order.priority,
  });

  return { workflowId, order_id: order.id, scenario: 'normal_flow' };
}

// ─── Scenario 2: Emergency Arrival ────────────────────────

async function runEmergencyArrival(): Promise<any> {
  // Create a fresh STAT order
  const pts = await db.select().from(patients);
  if (pts.length === 0) throw new Error('No patients in database. Run db:seed first.');

  const newOrder = await db.insert(imagingOrders).values({
    patientId: pts[0].id,
    orderingPhysician: 'Dr. Emergency',
    modality: 'CT',
    bodyPart: 'Head',
    clinicalIndication: 'Acute onset severe headache, GCS 12, rule out intracranial hemorrhage',
    contrastRequired: 'no',
    priority: 'stat',
    status: 'pending',
  }).returning();

  const workflowId = await orchestratorAgent.startWorkflow({
    type: 'emergency_imaging_order',
    order_id: newOrder[0].id,
    modality: 'CT',
    body_part: 'Head',
    priority: 'stat',
    source: 'emergency_department',
  });

  return { workflowId, order_id: newOrder[0].id, scenario: 'emergency_arrival', priority: 'stat' };
}

// ─── Scenario 3: Scanner Failure ──────────────────────────

async function runScannerFailure(): Promise<any> {
  // Set CT-1 to offline
  await db.update(scanners).set({ status: 'offline', lastHeartbeat: new Date() }).where(eq(scanners.id, 'CT-1'));

  const workflowId = await orchestratorAgent.startWorkflow({
    type: 'scanner_failure',
    scanner_id: 'CT-1',
    priority: 'urgent',
    failure_reason: 'Hardware malfunction — coolant system error',
    affected_modality: 'CT',
  });

  return { workflowId, scanner_id: 'CT-1', scenario: 'scanner_failure' };
}

// ─── Scenario 4: Workload Rebalance ──────────────────────

async function runWorkloadRebalance(): Promise<any> {
  // Artificially overload one radiologist
  const rads = await db.select().from(radiologists);
  if (rads.length === 0) throw new Error('No radiologists in database. Run db:seed first.');

  // Find or create an overloaded radiologist
  const overloaded = rads[0];
  await db.update(radiologists).set({ currentLoad: 15 }).where(eq(radiologists.id, overloaded.id));

  // Create a new order that would normally go to this overloaded radiologist
  const pts = await db.select().from(patients);
  const newOrder = await db.insert(imagingOrders).values({
    patientId: pts[1]?.id || pts[0].id,
    orderingPhysician: 'Dr. Rebalance',
    modality: 'MRI',
    bodyPart: 'Brain',
    clinicalIndication: 'Chronic headache, MRI brain for evaluation',
    contrastRequired: 'yes',
    priority: 'routine',
    status: 'pending',
  }).returning();

  const workflowId = await orchestratorAgent.startWorkflow({
    type: 'imaging_order_placed',
    order_id: newOrder[0].id,
    modality: 'MRI',
    body_part: 'Brain',
    priority: 'routine',
    note: 'Workload rebalance test — primary radiologist overloaded',
  });

  return {
    workflowId,
    order_id: newOrder[0].id,
    overloaded_radiologist: overloaded.name,
    previous_load: overloaded.currentLoad,
    inflated_load: 15,
    scenario: 'workload_rebalance',
  };
}
