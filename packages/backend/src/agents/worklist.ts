/**
 * Worklist Agent
 *
 * Builds and manages radiologist reading queues:
 *   - Scores studies by priority (STAT > URGENT > ROUTINE, modified by AI findings)
 *   - Matches subspecialty (neuro studies → neuroradiologist)
 *   - Balances load across available radiologists
 *   - Reprioritizes dynamically when AI triage flags urgent cases
 */

import { BaseAgent } from './base';
import type { A2ATask } from '../a2a/types';

const PRIORITY_SCORES: Record<string, number> = {
  stat: 100,
  critical: 90,
  urgent: 70,
  routine: 10,
};

const SUBSPECIALTY_MAP: Record<string, string> = {
  Head: 'Neuroradiology',
  Brain: 'Neuroradiology',
  Spine: 'Neuroradiology',
  Chest: 'Cardiothoracic',
  Heart: 'Cardiothoracic',
  Lung: 'Cardiothoracic',
  Knee: 'Musculoskeletal',
  Shoulder: 'Musculoskeletal',
  Hip: 'Musculoskeletal',
};

export class WorklistAgent extends BaseAgent {
  constructor() {
    super({
      name: 'WorklistAgent',
      role: 'Reading Worklist Management',
      description: 'Assigns studies to radiologists based on priority, subspecialty, and workload',
      capabilities: [
        { name: 'assign_to_worklist', description: 'Assign a study to the optimal radiologist', parameters: { order_id: 'string', body_part: 'string', priority: 'string' } },
        { name: 'reprioritize_study', description: 'Reprioritize a study based on AI findings', parameters: { order_id: 'string', urgency: 'string' } },
      ],
    });
  }

  protected async handleTask(task: A2ATask): Promise<Record<string, unknown>> {
    switch (task.type) {
      case 'reprioritize_study':
        return this.handleReprioritize(task);
      case 'assign_to_worklist':
      default:
        return this.handleAssignment(task);
    }
  }

  private async handleAssignment(task: A2ATask): Promise<Record<string, unknown>> {
    const { order_id, body_part, priority } = task.input as {
      order_id: string;
      body_part: string;
      priority: string;
    };

    this.logReasoning(task.workflowId, `Assigning order ${order_id} to worklist (${body_part}, ${priority})`);

    // Step 1: Determine subspecialty
    const subspecialty = SUBSPECIALTY_MAP[body_part] || 'General';
    this.logReasoning(task.workflowId, `Mapped body part "${body_part}" → subspecialty "${subspecialty}"`);

    // Step 2: Get available radiologists (prefer matching subspecialty)
    const radsResult = await this.callMCPTool('reporting', 'get_available_radiologists', { subspecialty }, task.workflowId);

    let radiologists = radsResult.data as any[];
    if (!Array.isArray(radiologists) || radiologists.length === 0) {
      // Fallback to any available radiologist
      this.logReasoning(task.workflowId, `No ${subspecialty} specialists — falling back to all available`);
      const allRadsResult = await this.callMCPTool('reporting', 'get_available_radiologists', {}, task.workflowId);
      radiologists = allRadsResult.data as any[];
    }

    if (!Array.isArray(radiologists) || radiologists.length === 0) {
      throw new Error('No radiologists available for assignment');
    }

    // Step 3: Pick radiologist with lowest current load
    const sorted = [...radiologists].sort((a: any, b: any) => (a.currentLoad || a.current_load || 0) - (b.currentLoad || b.current_load || 0));
    const chosen = sorted[0];

    this.logReasoning(task.workflowId, `Selected: ${chosen.name} (load: ${chosen.currentLoad || chosen.current_load}, specialty: ${chosen.subspecialty})`);

    // Step 4: Calculate priority score
    const priorityScore = PRIORITY_SCORES[priority] || PRIORITY_SCORES.routine;

    // Step 5: Assign
    const assignResult = await this.callMCPTool('reporting', 'assign_study', {
      order_id,
      radiologist_id: chosen.id,
      priority_score: priorityScore,
    }, task.workflowId);

    this.logReasoning(task.workflowId, `✅ Study assigned to ${chosen.name} with priority ${priorityScore}`);

    await this.logAudit(task.workflowId, task.id, 'study_assigned', {
      order_id,
      radiologist: chosen.name,
      radiologist_id: chosen.id,
      subspecialty,
      priorityScore,
    });

    return {
      order_id,
      assigned: true,
      radiologist: chosen.name,
      radiologist_id: chosen.id,
      subspecialty,
      priorityScore,
    };
  }

  private async handleReprioritize(task: A2ATask): Promise<Record<string, unknown>> {
    const { order_id, urgency, ai_finding, confidence } = task.input as {
      order_id: string;
      urgency: string;
      ai_finding?: string;
      confidence?: number;
    };

    this.logReasoning(task.workflowId, `🚨 Reprioritizing order ${order_id} to ${urgency} based on AI finding`);

    // Send notification about critical reprioritization
    await this.callMCPTool('notification', 'send_alert', {
      recipient: 'radiology-supervisor',
      channel: 'dashboard',
      message: `Study ${order_id} reprioritized to ${urgency}: ${ai_finding} (confidence: ${confidence})`,
      urgency,
    }, task.workflowId);

    await this.logAudit(task.workflowId, task.id, 'study_reprioritized', {
      order_id,
      urgency,
      ai_finding,
      confidence,
    });

    return {
      order_id,
      reprioritized: true,
      newUrgency: urgency,
      ai_finding,
    };
  }
}
