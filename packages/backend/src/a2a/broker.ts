import { EventEmitter } from 'events';
import { Router } from 'express';
import { A2ATask, TaskStatusUpdate, A2AMessage } from './types';
import { sseManager } from '../sse/manager';
import { agentRegistry } from './agent-card';

class A2ABroker extends EventEmitter {
  private taskHistory: A2ATask[] = [];

  constructor() {
    super();
    // Maximize listeners for multiple agents
    this.setMaxListeners(50);
  }

  /**
   * Dispatch a task from one agent to another.
   */
  dispatchTask(task: A2ATask): void {
    this.taskHistory.push(task);
    
    // Broadcast message via SSE for frontend swarm graph animation
    sseManager.broadcastToWorkflow(task.workflowId, 'a2a_message', {
      type: 'task_request',
      from: task.fromAgent,
      to: task.toAgent,
      taskType: task.type,
      taskId: task.id
    });

    // Emit event that the target agent should be listening for
    this.emit(`task:${task.toAgent}`, task);
    
    console.log(`📡 [A2A] Task Dispatched: ${task.fromAgent} -> ${task.toAgent} (${task.type})`);
  }

  /**
   * Update the status of a task.
   */
  updateTaskStatus(update: TaskStatusUpdate): void {
    const task = this.taskHistory.find(t => t.id === update.taskId);
    if (task) {
      task.status = update.status;
      task.updatedAt = new Date();
      if (update.output) task.output = update.output;
      if (update.status === 'completed' || update.status === 'failed') {
        task.completedAt = new Date();
      }

      // Broadcast status update via SSE
      sseManager.broadcastToWorkflow(update.workflowId, 'a2a_message', {
        type: 'status_update',
        from: update.agentName,
        taskId: update.taskId,
        status: update.status
      });

      // Emit event that the original sender might be listening for
      this.emit(`status:${update.taskId}`, update);
      
      console.log(`📡 [A2A] Task Updated: ${update.agentName} -> ${update.status} (${update.taskId})`);
    }
  }

  getTaskHistory(workflowId?: string): A2ATask[] {
    if (workflowId) {
      return this.taskHistory.filter(t => t.workflowId === workflowId);
    }
    return this.taskHistory;
  }
}

export const a2aBroker = new A2ABroker();

// --- A2A Express Routes ---
export const a2aRouter = Router();

a2aRouter.get('/api/a2a/agents', (_req, res) => {
  res.json({ agents: agentRegistry.listAgents() });
});

a2aRouter.get('/api/a2a/tasks/:workflowId', (req, res) => {
  res.json({ tasks: a2aBroker.getTaskHistory(req.params.workflowId) });
});
