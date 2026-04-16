/**
 * Audit Logger Routes
 *
 * REST endpoints for querying the audit trail.
 */

import { Router } from 'express';
import { db } from '../db/connection';
import { auditLogs } from '../db/schema';
import { eq, desc } from 'drizzle-orm';

export const auditRouter = Router();

/**
 * GET /api/audit/:workflowId — Get all audit logs for a workflow, newest first.
 */
auditRouter.get('/api/audit/:workflowId', async (req, res) => {
  try {
    const logs = await db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.workflowId, req.params.workflowId))
      .orderBy(desc(auditLogs.timestamp));

    res.json({ logs, count: logs.length });
  } catch (error) {
    res.status(500).json({ error: String(error) });
  }
});

/**
 * GET /api/audit — Get the most recent audit logs across all workflows.
 */
auditRouter.get('/api/audit', async (req, res) => {
  try {
    const limit = parseInt(req.query.limit as string) || 50;
    const logs = await db
      .select()
      .from(auditLogs)
      .orderBy(desc(auditLogs.timestamp))
      .limit(limit);

    res.json({ logs, count: logs.length });
  } catch (error) {
    res.status(500).json({ error: String(error) });
  }
});
