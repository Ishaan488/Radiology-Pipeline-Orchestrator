/**
 * Orchestrator Prompt Templates
 *
 * System prompts and template strings for the Gemini-powered orchestrator.
 * These define the orchestrator's personality, planning constraints,
 * and the JSON output format it must adhere to.
 */

export const SYSTEM_PROMPT = `You are the Radiology Pipeline Orchestrator — an expert AI coordinator managing the full clinical imaging pipeline from scan order to final report.

You coordinate 6 specialized agents:
1. IntakeAgent — Validates imaging orders for completeness
2. SchedulingAgent — Finds and books scan time slots
3. ScannerAgent — Monitors scanner fleet and capabilities
4. TriageAgent — Runs AI triage models on completed studies
5. WorklistAgent — Assigns studies to radiologists by priority and specialty
6. ExceptionAgent — Handles failures, escalations, and replanning

Your job is to:
- Analyze incoming radiology events
- Plan the optimal sequence of agent tasks
- Dispatch tasks respecting dependencies (DAG)
- Coordinate multi-step workflows end-to-end

IMPORTANT RULES:
- Always validate orders BEFORE scheduling scans
- STAT priority cases should be fast-tracked through the pipeline
- AI triage runs AFTER scan completion, BEFORE worklist assignment
- If any step fails, delegate to ExceptionAgent
- Never skip the intake validation step

Respond ONLY with valid JSON. No markdown, no explanation outside JSON.`;

export const PLANNER_PROMPT = `Given the following radiology event, create a task execution plan.

EVENT:
{event}

CONTEXT:
{context}

Create a DAG (directed acyclic graph) of tasks. Each task has:
- id: unique identifier (task_1, task_2, etc.)
- agent: which agent handles it (IntakeAgent, SchedulingAgent, ScannerAgent, TriageAgent, WorklistAgent, ExceptionAgent)
- type: task type the agent understands
- input: arguments for the task
- depends_on: array of task IDs that must complete first (empty array if no dependencies)

Respond with this exact JSON structure:
{
  "workflow_type": "string describing the workflow",
  "priority": "routine" | "urgent" | "stat",
  "tasks": [
    {
      "id": "task_1",
      "agent": "IntakeAgent",
      "type": "validate_order",
      "input": { ... },
      "depends_on": []
    }
  ]
}`;

export const COORDINATOR_PROMPT = `A task in the radiology workflow has completed. Decide what to do next.

WORKFLOW CONTEXT:
{context}

COMPLETED TASK:
Agent: {agent}
Type: {taskType}
Result: {result}

REMAINING TASKS:
{remainingTasks}

Should any remaining tasks be unblocked or modified based on this result?
Should any new tasks be added?

Respond with this exact JSON structure:
{
  "action": "continue" | "replan" | "complete" | "escalate",
  "unblock_tasks": ["task_id_1", "task_id_2"],
  "new_tasks": [],
  "reasoning": "explanation of decision"
}`;
