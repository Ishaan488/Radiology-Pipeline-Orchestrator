/**
 * Core API Routes
 *
 * REST endpoints for workflows, imaging orders, scanners, and radiologists.
 */

import { Router } from 'express';
import { db } from '../db/connection';
import { workflows, workflowTasks, imagingOrders, patients, scanners, radiologists, scanSlots, aiTriageResults } from '../db/schema';
import { eq, desc } from 'drizzle-orm';

export const workflowRoutes = Router();
export const orderRoutes = Router();
export const scannerRoutes = Router();

// ─── Workflow Routes ──────────────────────────────────────

workflowRoutes.get('/', async (_req, res) => {
  try {
    const wfs = await db.select().from(workflows).orderBy(desc(workflows.createdAt));
    res.json({ workflows: wfs });
  } catch (error) {
    res.status(500).json({ error: String(error) });
  }
});

workflowRoutes.get('/:id', async (req, res) => {
  try {
    const wfRows = await db.select().from(workflows).where(eq(workflows.id, req.params.id));
    if (wfRows.length === 0) {
      res.status(404).json({ error: 'Workflow not found' });
      return;
    }

    const tasks = await db
      .select()
      .from(workflowTasks)
      .where(eq(workflowTasks.workflowId, req.params.id));

    res.json({ workflow: wfRows[0], tasks });
  } catch (error) {
    res.status(500).json({ error: String(error) });
  }
});

// ─── Order Routes ─────────────────────────────────────────

orderRoutes.get('/', async (_req, res) => {
  try {
    const orders = await db
      .select({
        order: imagingOrders,
        patientName: patients.name,
      })
      .from(imagingOrders)
      .leftJoin(patients, eq(imagingOrders.patientId, patients.id))
      .orderBy(desc(imagingOrders.createdAt));

    res.json({ orders });
  } catch (error) {
    res.status(500).json({ error: String(error) });
  }
});

orderRoutes.get('/:id', async (req, res) => {
  try {
    const rows = await db
      .select({
        order: imagingOrders,
        patientName: patients.name,
      })
      .from(imagingOrders)
      .leftJoin(patients, eq(imagingOrders.patientId, patients.id))
      .where(eq(imagingOrders.id, req.params.id));

    if (rows.length === 0) {
      res.status(404).json({ error: 'Order not found' });
      return;
    }

    // Also fetch triage results and scan slots
    const triageResults = await db.select().from(aiTriageResults).where(eq(aiTriageResults.orderId, req.params.id));
    const slots = await db.select().from(scanSlots).where(eq(scanSlots.orderId, req.params.id));

    res.json({ ...rows[0], triageResults, scanSlots: slots });
  } catch (error) {
    res.status(500).json({ error: String(error) });
  }
});

// ─── Scanner Routes ───────────────────────────────────────

scannerRoutes.get('/', async (_req, res) => {
  try {
    const result = await db.select().from(scanners);
    res.json({ scanners: result });
  } catch (error) {
    res.status(500).json({ error: String(error) });
  }
});

scannerRoutes.get('/:id', async (req, res) => {
  try {
    const result = await db.select().from(scanners).where(eq(scanners.id, req.params.id));
    if (result.length === 0) {
      res.status(404).json({ error: 'Scanner not found' });
      return;
    }

    const slots = await db.select().from(scanSlots).where(eq(scanSlots.scannerId, req.params.id));
    res.json({ scanner: result[0], activeSlots: slots });
  } catch (error) {
    res.status(500).json({ error: String(error) });
  }
});

// ─── Radiologist Routes ───────────────────────────────────

export const radiologistRoutes = Router();

radiologistRoutes.get('/', async (_req, res) => {
  try {
    const result = await db.select().from(radiologists);
    res.json({ radiologists: result });
  } catch (error) {
    res.status(500).json({ error: String(error) });
  }
});
