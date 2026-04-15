/**
 * AI Triage Agent
 *
 * Runs AI triage on completed imaging studies:
 *   - Determines if study warrants AI triage (based on modality + clinical indication)
 *   - Runs appropriate model
 *   - Interprets confidence scores
 *   - Flags STAT findings and triggers Worklist Agent reprioritization
 */

import { BaseAgent } from './base';
import type { A2ATask } from '../a2a/types';

export class TriageAgent extends BaseAgent {
  constructor() {
    super({
      name: 'TriageAgent',
      role: 'AI Triage',
      description: 'Runs AI models on imaging studies to detect anomalies and prioritize urgent findings',
      capabilities: [
        { name: 'run_triage', description: 'Run AI triage on a study', parameters: { order_id: 'string', modality: 'string', body_part: 'string' } },
      ],
    });
  }

  protected async handleTask(task: A2ATask): Promise<Record<string, unknown>> {
    const { order_id, modality, body_part } = task.input as {
      order_id: string;
      modality: string;
      body_part: string;
    };

    this.logReasoning(task.workflowId, `Running AI triage for order ${order_id}: ${modality} ${body_part}`);

    // Step 1: Check available models
    const modelsResult = await this.callMCPTool('ai_inference', 'list_available_models', { modality }, task.workflowId);
    this.logReasoning(task.workflowId, `Available AI models`, modelsResult.data);

    // Step 2: Run triage
    const triageResult = await this.callMCPTool('ai_inference', 'run_triage', {
      order_id,
      modality,
      body_part,
    }, task.workflowId);

    if (!triageResult.success) {
      throw new Error(`AI triage failed: ${triageResult.error}`);
    }

    const finding = triageResult.data as any;
    this.logReasoning(task.workflowId, `AI Triage Result`, {
      finding: finding.finding,
      confidence: finding.confidence,
      urgency: finding.urgencyLevel || finding.urgency_level,
    });

    // Step 3: If critical finding, flag for immediate attention
    const urgencyLevel = finding.urgencyLevel || finding.urgency_level || 'normal';
    if (urgencyLevel === 'critical') {
      this.logReasoning(task.workflowId, `🚨 CRITICAL FINDING — flagging for immediate radiologist review`);

      // Notify Worklist Agent to reprioritize
      this.sendA2ATask('WorklistAgent', 'reprioritize_study', {
        order_id,
        urgency: 'critical',
        ai_finding: finding.finding,
        confidence: finding.confidence,
      }, task.workflowId, 10);

      // Send alert via notification
      await this.callMCPTool('notification', 'send_alert', {
        recipient: 'on-call-radiologist',
        channel: 'pager',
        message: `CRITICAL AI FINDING: ${finding.finding} (confidence: ${finding.confidence}) for order ${order_id}`,
        urgency: 'critical',
      }, task.workflowId);
    }

    await this.logAudit(task.workflowId, task.id, 'ai_triage_completed', {
      order_id,
      finding: finding.finding,
      confidence: finding.confidence,
      urgencyLevel,
    });

    return {
      order_id,
      triage_id: finding.id,
      finding: finding.finding,
      confidence: finding.confidence,
      urgencyLevel,
      modelUsed: finding.modelName || finding.model_name,
      critical: urgencyLevel === 'critical',
    };
  }
}
