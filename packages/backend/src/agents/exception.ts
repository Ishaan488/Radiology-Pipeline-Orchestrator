/**
 * Exception Agent
 *
 * Handles disruptions and triggers replanning:
 *   - Scanner failure → redistribute affected cases
 *   - Missed SLA → escalate to supervisor
 *   - Staff shortage → adjust worklists
 *   - Triggers Orchestrator's dynamic replanning
 */

import { BaseAgent } from './base';
import type { A2ATask } from '../a2a/types';

export class ExceptionAgent extends BaseAgent {
  constructor() {
    super({
      name: 'ExceptionAgent',
      role: 'Exception Handling & Recovery',
      description: 'Handles disruptions, triggers replanning, and manages escalation workflows',
      capabilities: [
        { name: 'handle_escalation', description: 'Handle an escalated issue from another agent', parameters: { reason: 'string' } },
        { name: 'scanner_failure', description: 'Handle scanner failure and redistribute cases', parameters: { scanner_id: 'string' } },
        { name: 'sla_breach', description: 'Handle SLA breach escalation', parameters: { order_id: 'string' } },
      ],
    });
  }

  protected async handleTask(task: A2ATask): Promise<Record<string, unknown>> {
    switch (task.type) {
      case 'scanner_failure':
        return this.handleScannerFailure(task);
      case 'sla_breach':
        return this.handleSLABreach(task);
      case 'handle_escalation':
      default:
        return this.handleEscalation(task);
    }
  }

  private async handleScannerFailure(task: A2ATask): Promise<Record<string, unknown>> {
    const { scanner_id } = task.input as { scanner_id: string };

    this.logReasoning(task.workflowId, `🚨 Handling scanner failure: ${scanner_id}`);

    // Step 1: Get status of the failed scanner to find affected slots
    const statusResult = await this.callMCPTool('scanner', 'get_scanner_status', { scanner_id }, task.workflowId);
    const affectedQueue = statusResult.data?.active_queue || [];

    this.logReasoning(task.workflowId, `${(affectedQueue as any[]).length} cases affected by scanner ${scanner_id} failure`);

    // Step 2: Find alternative scanners
    const scannerInfo = statusResult.data?.scanner as any;
    const modality = scannerInfo?.modality || 'CT';

    const alternativesResult = await this.callMCPTool('scanner', 'list_scanners', { modality }, task.workflowId);
    const alternatives = (alternativesResult.data as any[])?.filter?.((s: any) => s.status === 'online' && s.id !== scanner_id) || [];

    this.logReasoning(task.workflowId, `Found ${alternatives.length} alternative ${modality} scanners`);

    // Step 3: Send escalation notification
    await this.callMCPTool('notification', 'send_escalation', {
      target_role: 'radiology-supervisor',
      workflow_id: task.workflowId,
      reason: `Scanner ${scanner_id} failure. ${(affectedQueue as any[]).length} cases need redistribution. ${alternatives.length} alternative scanners available.`,
    }, task.workflowId);

    // Step 4: For each affected case, request rescheduling
    for (const slot of (affectedQueue as any[])) {
      if (slot.orderId && alternatives.length > 0) {
        this.sendA2ATask('SchedulingAgent', 'schedule_scan', {
          order_id: slot.orderId,
          modality,
          priority: 'urgent', // Bump priority since they were already scheduled
        }, task.workflowId, 8);
      }
    }

    await this.logAudit(task.workflowId, task.id, 'scanner_failure_handled', {
      scanner_id,
      affected_cases: (affectedQueue as any[]).length,
      alternatives_available: alternatives.length,
    });

    return {
      scanner_id,
      handled: true,
      affected_cases: (affectedQueue as any[]).length,
      alternatives_available: alternatives.length,
      action: alternatives.length > 0 ? 'redistributing' : 'escalated_to_supervisor',
    };
  }

  private async handleSLABreach(task: A2ATask): Promise<Record<string, unknown>> {
    const { order_id, breach_type } = task.input as { order_id: string; breach_type?: string };

    this.logReasoning(task.workflowId, `⏰ SLA breach for order ${order_id}: ${breach_type || 'unknown'}`);

    await this.callMCPTool('notification', 'send_escalation', {
      target_role: 'radiology-supervisor',
      workflow_id: task.workflowId,
      reason: `SLA breach for order ${order_id}: ${breach_type || 'turnaround time exceeded'}`,
    }, task.workflowId);

    await this.logAudit(task.workflowId, task.id, 'sla_breach_escalated', { order_id, breach_type });

    return {
      order_id,
      escalated: true,
      breach_type: breach_type || 'turnaround_time',
    };
  }

  private async handleEscalation(task: A2ATask): Promise<Record<string, unknown>> {
    const { originalAgent, reason } = task.input as {
      originalAgent: string;
      reason: string;
      originalTask?: any;
    };

    this.logReasoning(task.workflowId, `⚠️ Escalation from ${originalAgent}: ${reason}`);

    // Send notification about the escalation
    await this.callMCPTool('notification', 'send_escalation', {
      target_role: 'system-administrator',
      workflow_id: task.workflowId,
      reason: `Agent ${originalAgent} escalated: ${reason}`,
    }, task.workflowId);

    await this.logAudit(task.workflowId, task.id, 'escalation_handled', { originalAgent, reason });

    return {
      handled: true,
      originalAgent,
      reason,
      action: 'notified_supervisor',
    };
  }
}
