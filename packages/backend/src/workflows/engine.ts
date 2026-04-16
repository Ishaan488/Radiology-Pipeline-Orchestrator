/**
 * Workflow Engine
 *
 * Manages workflow lifecycle:
 *   - Create workflows from events
 *   - Schedule tasks with dependency tracking (DAG)
 *   - Complete tasks and dispatch ready dependents
 *   - Query workflow state
 */

import { randomUUID } from 'crypto';
import { db } from '../db/connection';
import { workflows, workflowTasks } from '../db/schema';
import { eq } from 'drizzle-orm';
import { sseManager } from '../sse/manager';

export interface WorkflowPlan {
  type: string;
  priority: string;
  context: Record<string, unknown>;
  tasks: {
    id: string;           // plan ID like "task_1"
    agent: string;
    type: string;
    input: Record<string, unknown>;
    depends_on: string[]; // plan IDs
  }[];
}

export interface WorkflowRecord {
  id: string;
  orderId: string | null;
  type: string;
  status: string;
  context: Record<string, unknown>;
  tasks: TaskRecord[];
}

export interface TaskRecord {
  id: string;
  planId: string;
  workflowId: string;
  agent: string;
  type: string;
  status: string;
  input: Record<string, unknown>;
  output?: Record<string, unknown>;
  dependsOn: string[];
  priority: number;
}

class WorkflowEngine {
  /**
   * Create a new workflow and persist its tasks.
   */
  async createWorkflow(
    orderId: string | null,
    plan: WorkflowPlan
  ): Promise<WorkflowRecord> {
    const workflowId = randomUUID();

    // Insert workflow record
    await db.insert(workflows).values({
      id: workflowId,
      orderId,
      type: plan.type,
      status: 'planning',
      context: plan.context,
    });

    // Insert all tasks
    const taskRecords: TaskRecord[] = [];
    const planIdToDbId = new Map<string, string>();

    for (const t of plan.tasks) {
      const taskId = randomUUID();
      planIdToDbId.set(t.id, taskId);

      const priority = plan.priority === 'stat' ? 10 : plan.priority === 'urgent' ? 5 : 0;

      taskRecords.push({
        id: taskId,
        planId: t.id,
        workflowId,
        agent: t.agent,
        type: t.type,
        status: 'pending',
        input: t.input,
        dependsOn: t.depends_on,
        priority,
      });
    }

    for (const rec of taskRecords) {
      await db.insert(workflowTasks).values({
        id: rec.id,
        workflowId: rec.workflowId,
        agent: rec.agent,
        type: rec.type,
        status: 'pending',
        input: rec.input,
        dependsOn: rec.dependsOn,
        priority: rec.priority,
      });
    }

    // Update workflow to in_progress
    await db.update(workflows).set({ status: 'in_progress' }).where(eq(workflows.id, workflowId));

    sseManager.broadcastToWorkflow(workflowId, 'workflow_created', {
      workflowId,
      type: plan.type,
      taskCount: taskRecords.length,
    });

    return {
      id: workflowId,
      orderId,
      type: plan.type,
      status: 'in_progress',
      context: plan.context,
      tasks: taskRecords,
    };
  }

  /**
   * Get tasks that are ready to execute (all dependencies completed).
   */
  async getReadyTasks(workflowId: string): Promise<TaskRecord[]> {
    const allTasks = await db.select().from(workflowTasks).where(eq(workflowTasks.workflowId, workflowId));

    const completedPlanIds = new Set<string>();
    const planIdMap = new Map<string, typeof allTasks[0]>();

    // Build a map of task index to plan ID
    for (let i = 0; i < allTasks.length; i++) {
      const planId = `task_${i + 1}`;
      planIdMap.set(planId, allTasks[i]);
      if (allTasks[i].status === 'completed') {
        completedPlanIds.add(planId);
      }
    }

    const readyTasks: TaskRecord[] = [];
    for (let i = 0; i < allTasks.length; i++) {
      const task = allTasks[i];
      if (task.status !== 'pending') continue;

      const deps = (task.dependsOn as string[]) || [];
      const allDepsCompleted = deps.every(dep => completedPlanIds.has(dep));

      if (allDepsCompleted) {
        readyTasks.push({
          id: task.id,
          planId: `task_${i + 1}`,
          workflowId: task.workflowId,
          agent: task.agent,
          type: task.type,
          status: task.status,
          input: task.input as Record<string, unknown>,
          dependsOn: deps,
          priority: task.priority || 0,
        });
      }
    }

    return readyTasks;
  }

  /**
   * Mark a task as completed and check for newly ready tasks.
   */
  async completeTask(
    taskId: string,
    output: Record<string, unknown>
  ): Promise<TaskRecord[]> {
    // Update task status
    await db.update(workflowTasks).set({
      status: 'completed',
      output,
      completedAt: new Date(),
      updatedAt: new Date(),
    }).where(eq(workflowTasks.id, taskId));

    // Find the workflow this task belongs to
    const taskRows = await db.select().from(workflowTasks).where(eq(workflowTasks.id, taskId));
    if (taskRows.length === 0) return [];

    const workflowId = taskRows[0].workflowId;

    // Check if workflow is complete
    const allTasks = await db.select().from(workflowTasks).where(eq(workflowTasks.workflowId, workflowId));
    const allComplete = allTasks.every(t => t.status === 'completed' || t.status === 'skipped');

    if (allComplete) {
      await db.update(workflows).set({
        status: 'completed',
        completedAt: new Date(),
        updatedAt: new Date(),
      }).where(eq(workflows.id, workflowId));

      sseManager.broadcastToWorkflow(workflowId, 'workflow_completed', { workflowId });
    }

    // Return newly ready tasks
    return this.getReadyTasks(workflowId);
  }

  /**
   * Mark a task as failed.
   */
  async failTask(taskId: string, error: string): Promise<void> {
    await db.update(workflowTasks).set({
      status: 'failed',
      output: { error },
      updatedAt: new Date(),
    }).where(eq(workflowTasks.id, taskId));
  }

  /**
   * Get full workflow state.
   */
  async getWorkflow(workflowId: string): Promise<any> {
    const wfRows = await db.select().from(workflows).where(eq(workflows.id, workflowId));
    if (wfRows.length === 0) return null;

    const tasks = await db.select().from(workflowTasks).where(eq(workflowTasks.workflowId, workflowId));

    return {
      ...wfRows[0],
      tasks,
    };
  }

  /**
   * List all workflows.
   */
  async listWorkflows(): Promise<any[]> {
    return db.select().from(workflows);
  }
}

export const workflowEngine = new WorkflowEngine();
