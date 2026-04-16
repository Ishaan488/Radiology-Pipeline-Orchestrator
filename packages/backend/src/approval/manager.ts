/**
 * Approval Manager
 *
 * Human-in-the-loop approval endpoints.
 * When an agent requests approval (e.g. emergency slot bumping),
 * the task is paused until a human approves or rejects.
 */

import { Router } from 'express';
import { db } from '../db/connection';
import { approvalRequests, workflowTasks } from '../db/schema';
import { eq, desc } from 'drizzle-orm';
import { sseManager } from '../sse/manager';
import { a2aBroker } from '../a2a/broker';

export const approvalRouter = Router();

/**
 * GET /api/approvals — List all pending approval requests.
 */
approvalRouter.get('/api/approvals', async (req, res) => {
  try {
    const status = (req.query.status as string) || 'pending';
    const results = await db
      .select()
      .from(approvalRequests)
      .where(eq(approvalRequests.status, status as any))
      .orderBy(desc(approvalRequests.createdAt));

    res.json({ approvals: results, count: results.length });
  } catch (error) {
    res.status(500).json({ error: String(error) });
  }
});

/**
 * POST /api/approvals/:id/approve — Approve a request.
 */
approvalRouter.post('/api/approvals/:id/approve', async (req, res) => {
  try {
    const { id } = req.params;
    const { decided_by } = req.body;

    const result = await db
      .update(approvalRequests)
      .set({
        status: 'approved',
        decidedBy: decided_by || 'admin',
        decidedAt: new Date(),
      })
      .where(eq(approvalRequests.id, id))
      .returning();

    if (result.length === 0) {
      res.status(404).json({ error: 'Approval request not found' });
      return;
    }

    const approval = result[0];

    // Resume the paused task
    if (approval.taskId) {
      await db.update(workflowTasks).set({
        status: 'in_progress',
        updatedAt: new Date(),
      }).where(eq(workflowTasks.id, approval.taskId));
    }

    // Broadcast decision to SSE
    sseManager.broadcastToWorkflow(approval.workflowId, 'approval_decision', {
      approvalId: id,
      status: 'approved',
      decidedBy: decided_by || 'admin',
    });

    res.json({ success: true, approval: result[0] });
  } catch (error) {
    res.status(500).json({ error: String(error) });
  }
});

/**
 * POST /api/approvals/:id/reject — Reject a request.
 */
approvalRouter.post('/api/approvals/:id/reject', async (req, res) => {
  try {
    const { id } = req.params;
    const { decided_by, reason } = req.body;

    const result = await db
      .update(approvalRequests)
      .set({
        status: 'rejected',
        decidedBy: decided_by || 'admin',
        decidedAt: new Date(),
      })
      .where(eq(approvalRequests.id, id))
      .returning();

    if (result.length === 0) {
      res.status(404).json({ error: 'Approval request not found' });
      return;
    }

    const approval = result[0];

    // Fail the paused task
    if (approval.taskId) {
      await db.update(workflowTasks).set({
        status: 'failed',
        output: { rejection_reason: reason },
        updatedAt: new Date(),
      }).where(eq(workflowTasks.id, approval.taskId));
    }

    sseManager.broadcastToWorkflow(approval.workflowId, 'approval_decision', {
      approvalId: id,
      status: 'rejected',
      decidedBy: decided_by || 'admin',
      reason,
    });

    res.json({ success: true, approval: result[0] });
  } catch (error) {
    res.status(500).json({ error: String(error) });
  }
});
