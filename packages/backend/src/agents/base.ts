/**
 * BaseAgent — Foundation class for all radiology domain agents.
 *
 * Ported from Hospital-Workflow-Orchestrator with radiology adaptations.
 * Provides:
 *   - A2A task subscription and lifecycle management
 *   - MCP tool call wrappers with audit logging
 *   - SSE broadcasting for frontend observability
 *   - Escalation escape hatches
 *   - Retry logic with configurable limits
 */

import { randomUUID } from 'crypto';
import { a2aBroker } from '../a2a/broker';
import { agentRegistry } from '../a2a/agent-card';
import { mcpRegistry } from '../mcp/registry';
import { sseManager } from '../sse/manager';
import { db } from '../db/connection';
import { auditLogs } from '../db/schema';
import type { A2ATask, TaskStatusUpdate, AgentCard, Capability } from '../a2a/types';

const MAX_RETRY_ATTEMPTS = 3;

export abstract class BaseAgent {
  protected name: string;
  protected role: string;
  protected description: string;
  protected capabilities: Capability[];

  constructor(config: {
    name: string;
    role: string;
    description: string;
    capabilities: Capability[];
  }) {
    this.name = config.name;
    this.role = config.role;
    this.description = config.description;
    this.capabilities = config.capabilities;
  }

  /**
   * Start the agent — register its card and subscribe to A2A tasks.
   */
  start(): void {
    // Register agent card for discovery
    const card: AgentCard = {
      id: randomUUID(),
      name: this.name,
      role: this.role,
      description: this.description,
      capabilities: this.capabilities,
    };
    agentRegistry.register(card);

    // Subscribe to tasks directed at this agent
    a2aBroker.on(`task:${this.name}`, (task: A2ATask) => {
      this.handleTaskWrapper(task);
    });
  }

  /**
   * Wrapper that handles retries, error catching, and status updates.
   */
  private async handleTaskWrapper(task: A2ATask): Promise<void> {
    let attempt = 0;
    let lastError: string | undefined;

    while (attempt < MAX_RETRY_ATTEMPTS) {
      attempt++;
      try {
        // Notify: in progress
        this.sendStatusUpdate({
          taskId: task.id,
          workflowId: task.workflowId,
          agentName: this.name,
          status: 'in_progress',
        });

        // Broadcast reasoning start to SSE
        sseManager.broadcastToWorkflow(task.workflowId, 'agent_reasoning', {
          agent: this.name,
          phase: 'start',
          taskType: task.type,
          attempt,
        });

        // Delegate to actual agent implementation
        const result = await this.handleTask(task);

        // Notify: completed
        this.sendStatusUpdate({
          taskId: task.id,
          workflowId: task.workflowId,
          agentName: this.name,
          status: 'completed',
          output: result,
        });

        // Broadcast completion to SSE
        sseManager.broadcastToWorkflow(task.workflowId, 'agent_reasoning', {
          agent: this.name,
          phase: 'complete',
          taskType: task.type,
          result,
        });

        // Log audit
        await this.logAudit(task.workflowId, task.id, 'task_completed', { result });

        return; // Success — exit retry loop
      } catch (error) {
        lastError = error instanceof Error ? error.message : String(error);
        console.error(`[${this.name}] Attempt ${attempt}/${MAX_RETRY_ATTEMPTS} failed: ${lastError}`);

        await this.logAudit(task.workflowId, task.id, 'task_retry', {
          attempt,
          error: lastError,
        });

        if (attempt >= MAX_RETRY_ATTEMPTS) {
          // Exhausted retries — escalate
          this.sendStatusUpdate({
            taskId: task.id,
            workflowId: task.workflowId,
            agentName: this.name,
            status: 'failed',
            error: lastError,
          });

          sseManager.broadcastToWorkflow(task.workflowId, 'agent_reasoning', {
            agent: this.name,
            phase: 'failed',
            taskType: task.type,
            error: lastError,
          });

          await this.escalate(task, `Failed after ${MAX_RETRY_ATTEMPTS} attempts: ${lastError}`);
        }
      }
    }
  }

  /**
   * Abstract method — each agent implements its own logic here.
   */
  protected abstract handleTask(task: A2ATask): Promise<Record<string, unknown>>;

  // ─── Helpers ─────────────────────────────────────────────

  /**
   * Call an MCP tool with full audit trail and SSE X-Ray broadcasting.
   */
  protected async callMCPTool(
    server: string,
    tool: string,
    args: Record<string, unknown>,
    workflowId: string
  ): Promise<any> {
    // Broadcast tool call start for X-Ray tooltip
    sseManager.broadcastToWorkflow(workflowId, 'mcp_tool_call', {
      agent: this.name,
      server,
      tool,
      args,
      phase: 'start',
    });

    const result = await mcpRegistry.callTool(server, tool, args, {
      calledBy: this.name,
      workflowId,
    });

    // Broadcast tool result for X-Ray tooltip
    sseManager.broadcastToWorkflow(workflowId, 'mcp_tool_call', {
      agent: this.name,
      server,
      tool,
      result,
      phase: 'complete',
    });

    return result;
  }

  /**
   * Send an A2A task to another agent.
   */
  protected sendA2ATask(
    toAgent: string,
    type: string,
    input: Record<string, unknown>,
    workflowId: string,
    priority: number = 0
  ): A2ATask {
    const task: A2ATask = {
      id: randomUUID(),
      workflowId,
      fromAgent: this.name,
      toAgent,
      type,
      input,
      status: 'pending',
      priority,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    a2aBroker.dispatchTask(task);
    return task;
  }

  /**
   * Send a status update for a task.
   */
  protected sendStatusUpdate(update: TaskStatusUpdate): void {
    a2aBroker.updateTaskStatus(update);
  }

  /**
   * Broadcast reasoning log via SSE (visible in Agent Feed).
   */
  protected logReasoning(workflowId: string, message: string, data?: any): void {
    sseManager.broadcastToWorkflow(workflowId, 'agent_reasoning', {
      agent: this.name,
      message,
      data,
      timestamp: new Date().toISOString(),
    });
  }

  /**
   * Escalate to the Exception Agent when this agent can't handle something.
   */
  protected async escalate(task: A2ATask, reason: string): Promise<void> {
    console.warn(`⚠️ [${this.name}] Escalating: ${reason}`);

    await this.logAudit(task.workflowId, task.id, 'escalated', { reason });

    this.sendA2ATask('ExceptionAgent', 'handle_escalation', {
      originalAgent: this.name,
      originalTask: task,
      reason,
    }, task.workflowId, 10); // High priority
  }

  /**
   * Persist an audit log entry.
   */
  protected async logAudit(
    workflowId: string,
    taskId: string | null,
    action: string,
    details: Record<string, unknown>
  ): Promise<void> {
    try {
      await db.insert(auditLogs).values({
        workflowId,
        taskId,
        agent: this.name,
        action,
        details,
      });
    } catch (err) {
      console.error(`[${this.name}] Audit log write failed:`, err);
    }
  }
}
