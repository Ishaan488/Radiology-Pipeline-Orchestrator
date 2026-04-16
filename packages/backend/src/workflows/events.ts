/**
 * Event Router
 *
 * POST /api/events — Ingests radiology events and triggers workflows.
 *
 * Supported event types:
 *   - imaging_order_placed    → Full pipeline: validate → schedule → triage → assign
 *   - scanner_failure         → Exception handling flow
 *   - emergency_imaging_order → STAT priority pipeline
 *   - scan_completed          → Post-scan flow: triage → assign
 */

import { Router } from 'express';
import { orchestratorAgent } from '../agents/orchestrator';
import { sseManager } from '../sse/manager';

export const eventRouter = Router();

eventRouter.post('/api/events', async (req, res) => {
  const event = req.body;

  if (!event || !event.type) {
    res.status(400).json({ error: 'Missing event type' });
    return;
  }

  console.log(`\n📥 [EVENT] Received: ${event.type}`, JSON.stringify(event, null, 2));

  try {
    // Broadcast the raw event to all SSE clients
    sseManager.broadcastToAll('event_received', {
      type: event.type,
      data: event,
      timestamp: new Date().toISOString(),
    });

    // Enrich the event with defaults
    const enrichedEvent = enrichEvent(event);

    // Hand off to orchestrator for workflow planning
    const workflowId = await orchestratorAgent.startWorkflow(enrichedEvent);

    res.json({
      success: true,
      workflowId,
      eventType: event.type,
      message: `Workflow created and dispatched`,
    });
  } catch (error) {
    const errorMsg = error instanceof Error ? error.message : String(error);
    console.error(`❌ [EVENT] Processing failed:`, errorMsg);
    res.status(500).json({ error: errorMsg });
  }
});

/**
 * Enrich incoming events with sensible defaults based on type.
 */
function enrichEvent(event: Record<string, unknown>): Record<string, unknown> {
  switch (event.type) {
    case 'imaging_order_placed':
      return {
        ...event,
        priority: event.priority || 'routine',
        modality: event.modality || 'CT',
        body_part: event.body_part || 'unknown',
      };

    case 'emergency_imaging_order':
      return {
        ...event,
        priority: 'stat',
        modality: event.modality || 'CT',
        body_part: event.body_part || 'Head',
      };

    case 'scanner_failure':
      return {
        ...event,
        priority: 'urgent',
      };

    case 'scan_completed':
      return {
        ...event,
        priority: event.priority || 'routine',
      };

    default:
      return event;
  }
}
