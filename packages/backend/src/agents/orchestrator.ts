/**
 * Orchestrator Agent
 *
 * Gemini-powered brain that coordinates the entire radiology pipeline.
 * Ported from Hospital-Workflow-Orchestrator with radiology adaptations.
 *
 * Responsibilities:
 *   - Receives radiology events (imaging orders, scanner events, etc.)
 *   - Plans workflows using Gemini LLM (DAG of tasks)
 *   - Dispatches tasks to domain agents via A2A
 *   - Coordinates multi-step workflows, handling dependencies
 *   - Triggers replanning when disruptions occur
 */

import { randomUUID } from 'crypto';
import { GoogleGenAI } from '@google/genai';
import { BaseAgent } from './base';
import { a2aBroker } from '../a2a/broker';
import { sseManager } from '../sse/manager';
import { db } from '../db/connection';
import { workflows, workflowTasks } from '../db/schema';
import { eq } from 'drizzle-orm';
import { SYSTEM_PROMPT, PLANNER_PROMPT, COORDINATOR_PROMPT } from './orchestrator-prompts';
import type { A2ATask } from '../a2a/types';

class OrchestratorAgent extends BaseAgent {
  private ai: GoogleGenAI;

  constructor() {
    super({
      name: 'OrchestratorAgent',
      role: 'Workflow Orchestration',
      description: 'Gemini-powered coordinator that plans and manages the full radiology pipeline',
      capabilities: [
        { name: 'plan_workflow', description: 'Plan a workflow from an event', parameters: { event: 'object' } },
        { name: 'coordinate_step', description: 'Coordinate next step after task completion', parameters: { taskId: 'string' } },
      ],
    });

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || apiKey === 'your_gemini_api_key_here') {
      console.warn('⚠️  GEMINI_API_KEY not set — Orchestrator will use fallback planning');
    }
    this.ai = new GoogleGenAI({ apiKey: apiKey || 'dummy' });
  }

  protected async handleTask(task: A2ATask): Promise<Record<string, unknown>> {
    switch (task.type) {
      case 'plan_workflow':
        return this.planWorkflow(task);
      case 'coordinate_step':
        return this.coordinateStep(task);
      default:
        return this.planWorkflow(task);
    }
  }

  /**
   * Plan a new workflow from an incoming event using Gemini.
   */
  async startWorkflow(event: Record<string, unknown>): Promise<string> {
    const workflowId = randomUUID();

    this.logReasoning(workflowId, `📋 New radiology event received`, event);

    // Create workflow record in DB
    await db.insert(workflows).values({
      id: workflowId,
      orderId: (event.order_id as string) || null,
      type: (event.type as string) || 'imaging_order',
      status: 'planning',
      context: event,
    });

    sseManager.broadcastToWorkflow(workflowId, 'workflow_created', {
      workflowId,
      event,
    });

    // Plan with Gemini (or fallback)
    let plan: any;
    try {
      plan = await this.callGeminiPlanner(event, workflowId);
    } catch (err) {
      console.warn('Gemini planning failed, using fallback plan:', err);
      plan = this.createFallbackPlan(event);
    }

    this.logReasoning(workflowId, `📊 Workflow plan created`, plan);

    // Persist tasks to DB
    const taskRecords = [];
    for (const t of plan.tasks) {
      const taskId = randomUUID();
      taskRecords.push({
        id: taskId,
        planId: t.id, // e.g. "task_1"
        workflowId,
        agent: t.agent,
        type: t.type,
        status: 'pending' as const,
        input: t.input,
        dependsOn: t.depends_on || [],
        priority: plan.priority === 'stat' ? 10 : plan.priority === 'urgent' ? 5 : 0,
      });
    }

    for (const rec of taskRecords) {
      await db.insert(workflowTasks).values({
        id: rec.id,
        workflowId: rec.workflowId,
        agent: rec.agent,
        type: rec.type,
        status: rec.status,
        input: rec.input,
        dependsOn: rec.dependsOn,
        priority: rec.priority,
      });
    }

    // Update workflow status
    await db.update(workflows).set({ status: 'in_progress' }).where(eq(workflows.id, workflowId));

    // Dispatch ready tasks (those with no dependencies)
    const readyTasks = taskRecords.filter(t => !t.dependsOn || t.dependsOn.length === 0);
    for (const ready of readyTasks) {
      this.dispatchAgentTask(ready, workflowId);
    }

    return workflowId;
  }

  /**
   * Use Gemini to create the execution plan.
   */
  private async callGeminiPlanner(event: Record<string, unknown>, workflowId: string): Promise<any> {
    const prompt = PLANNER_PROMPT
      .replace('{event}', JSON.stringify(event, null, 2))
      .replace('{context}', JSON.stringify({ timestamp: new Date().toISOString() }));

    sseManager.broadcastToWorkflow(workflowId, 'agent_reasoning', {
      agent: this.name,
      phase: 'gemini_planning',
      message: 'Calling Gemini to create workflow plan...',
    });

    const response = await this.ai.models.generateContent({
      model: 'gemini-2.0-flash',
      contents: prompt,
      config: {
        systemInstruction: SYSTEM_PROMPT,
        temperature: 0.2,
      },
    });

    const text = response.text || '';
    // Strip markdown code fences if present
    const cleaned = text.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();

    return JSON.parse(cleaned);
  }

  /**
   * Fallback plan when Gemini is unavailable.
   */
  private createFallbackPlan(event: Record<string, unknown>): any {
    const orderId = (event.order_id as string) || 'unknown';
    const modality = (event.modality as string) || 'CT';
    const bodyPart = (event.body_part as string) || 'unknown';
    const priority = (event.priority as string) || 'routine';

    return {
      workflow_type: 'imaging_order_pipeline',
      priority,
      tasks: [
        {
          id: 'task_1',
          agent: 'IntakeAgent',
          type: 'validate_order',
          input: { order_id: orderId },
          depends_on: [],
        },
        {
          id: 'task_2',
          agent: 'SchedulingAgent',
          type: 'schedule_scan',
          input: { order_id: orderId, modality, priority },
          depends_on: ['task_1'],
        },
        {
          id: 'task_3',
          agent: 'TriageAgent',
          type: 'run_triage',
          input: { order_id: orderId, modality, body_part: bodyPart },
          depends_on: ['task_2'],
        },
        {
          id: 'task_4',
          agent: 'WorklistAgent',
          type: 'assign_to_worklist',
          input: { order_id: orderId, body_part: bodyPart, priority },
          depends_on: ['task_3'],
        },
      ],
    };
  }

  /**
   * Dispatch a planned task to its target agent via A2A.
   */
  private dispatchAgentTask(taskRecord: any, workflowId: string): void {
    const task: A2ATask = {
      id: taskRecord.id,
      workflowId,
      fromAgent: this.name,
      toAgent: taskRecord.agent,
      type: taskRecord.type,
      input: taskRecord.input,
      status: 'pending',
      priority: taskRecord.priority || 0,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    // Mark task as assigned in DB
    db.update(workflowTasks).set({ status: 'assigned' }).where(eq(workflowTasks.id, taskRecord.id)).then(() => {});

    a2aBroker.dispatchTask(task);
  }

  /**
   * Handle workflow plan requests from events.
   */
  private async planWorkflow(task: A2ATask): Promise<Record<string, unknown>> {
    const event = task.input;
    const workflowId = await this.startWorkflow(event);
    return { workflowId, status: 'planned_and_dispatched' };
  }

  /**
   * Coordinate next steps after a task completes.
   */
  private async coordinateStep(task: A2ATask): Promise<Record<string, unknown>> {
    const { workflowId, completedTaskId, result } = task.input as {
      workflowId: string;
      completedTaskId: string;
      result: any;
    };

    // Mark completed task
    await db.update(workflowTasks).set({
      status: 'completed',
      output: result,
      completedAt: new Date(),
    }).where(eq(workflowTasks.id, completedTaskId));

    // Find remaining tasks
    const allTasks = await db.select().from(workflowTasks).where(eq(workflowTasks.workflowId, workflowId));
    const pending = allTasks.filter(t => t.status === 'pending');
    const completed = allTasks.filter(t => t.status === 'completed');
    const completedPlanIds = completed.map(t => {
      // We need to map DB task back to plan IDs — for simplicity, use agent+type as key
      return `${t.agent}:${t.type}`;
    });

    // Check if any pending tasks have all dependencies met
    for (const pendingTask of pending) {
      const deps = (pendingTask.dependsOn as string[]) || [];
      // For fallback plans, deps are plan IDs like "task_1", map by order
      const allDepsCompleted = deps.length === 0 || deps.every(dep => {
        const depIndex = parseInt(dep.replace('task_', '')) - 1;
        return depIndex >= 0 && depIndex < completed.length;
      });

      if (allDepsCompleted) {
        this.dispatchAgentTask({
          id: pendingTask.id,
          agent: pendingTask.agent,
          type: pendingTask.type,
          input: pendingTask.input,
          priority: pendingTask.priority,
        }, workflowId);
      }
    }

    // Check if workflow is complete
    if (pending.length === 0) {
      await db.update(workflows).set({
        status: 'completed',
        completedAt: new Date(),
      }).where(eq(workflows.id, workflowId));

      sseManager.broadcastToWorkflow(workflowId, 'workflow_completed', { workflowId });
      this.logReasoning(workflowId, `✅ Workflow completed — all tasks done`);
    }

    return {
      workflowId,
      pendingTasks: pending.length,
      completedTasks: completed.length,
    };
  }
}

export const orchestratorAgent = new OrchestratorAgent();
