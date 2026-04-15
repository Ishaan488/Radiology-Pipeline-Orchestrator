/**
 * A2A Communication Types
 * 
 * Defines the contract for agent-to-agent task exchange,
 * capability discovery, and progress reporting.
 */

export interface Capability {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export interface AgentCard {
  id: string;
  name: string;
  role: string;
  description: string;
  capabilities: Capability[];
}

export type TaskStatus = 'pending' | 'in_progress' | 'waiting_approval' | 'completed' | 'failed' | 'cancelled';

export interface A2ATask {
  id: string;
  workflowId: string;
  fromAgent: string;
  toAgent: string;
  type: string;
  input: Record<string, unknown>;
  output?: Record<string, unknown>;
  status: TaskStatus;
  priority: number;
  reasoning?: string[];
  createdAt: Date;
  updatedAt: Date;
  completedAt?: Date;
}

export interface TaskStatusUpdate {
  taskId: string;
  workflowId: string;
  agentName: string;
  status: TaskStatus;
  output?: Record<string, unknown>;
  reasoning?: string;
  error?: string;
}

export interface A2AMessage {
  type: 'task_request' | 'status_update' | 'agent_announcement' | 'heartbeat';
  payload: any;
  timestamp: Date;
}
