/**
 * Workflow State Machine
 *
 * Defines valid state transitions for radiology workflows.
 * Enforces that workflows and tasks can only move through
 * allowed state paths.
 */

// Workflow-level states
const WORKFLOW_TRANSITIONS: Record<string, string[]> = {
  created:          ['planning', 'failed'],
  planning:         ['in_progress', 'failed'],
  in_progress:      ['waiting_approval', 'completed', 'failed', 'escalated'],
  waiting_approval: ['in_progress', 'completed', 'failed'],
  completed:        [], // terminal
  failed:           ['in_progress'], // allow retry
  escalated:        ['in_progress', 'failed'],
};

// Task-level states
const TASK_TRANSITIONS: Record<string, string[]> = {
  pending:          ['assigned', 'skipped'],
  assigned:         ['in_progress', 'failed'],
  in_progress:      ['waiting_approval', 'completed', 'failed'],
  waiting_approval: ['in_progress', 'completed', 'failed'],
  completed:        [], // terminal
  failed:           ['pending'], // allow retry
  skipped:          [], // terminal
};

export function canTransitionWorkflow(from: string, to: string): boolean {
  const allowed = WORKFLOW_TRANSITIONS[from];
  if (!allowed) return false;
  return allowed.includes(to);
}

export function canTransitionTask(from: string, to: string): boolean {
  const allowed = TASK_TRANSITIONS[from];
  if (!allowed) return false;
  return allowed.includes(to);
}

export function getWorkflowTransitions(state: string): string[] {
  return WORKFLOW_TRANSITIONS[state] || [];
}

export function getTaskTransitions(state: string): string[] {
  return TASK_TRANSITIONS[state] || [];
}
