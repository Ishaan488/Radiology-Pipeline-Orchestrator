/**
 * Intake Agent
 *
 * Validates incoming imaging orders:
 *   - Checks required fields (modality, body part, clinical indication)
 *   - Verifies no duplicate/recent imaging via PACS priors check
 *   - Flags incomplete orders (missing contrast info, etc.)
 */

import { BaseAgent } from './base';
import type { A2ATask } from '../a2a/types';

export class IntakeAgent extends BaseAgent {
  constructor() {
    super({
      name: 'IntakeAgent',
      role: 'Order Validation',
      description: 'Validates incoming imaging orders for completeness and clinical appropriateness',
      capabilities: [
        { name: 'validate_order', description: 'Validate an imaging order', parameters: { order_id: 'string' } },
      ],
    });
  }

  protected async handleTask(task: A2ATask): Promise<Record<string, unknown>> {
    const { order_id } = task.input as { order_id: string };

    this.logReasoning(task.workflowId, `Validating imaging order ${order_id}`);

    // Step 1: Fetch order from RIS
    const orderResult = await this.callMCPTool('ris', 'get_imaging_order', { order_id }, task.workflowId);

    if (!orderResult.success) {
      throw new Error(`Failed to fetch order: ${orderResult.error}`);
    }

    const order = orderResult.data;
    this.logReasoning(task.workflowId, `Order fetched`, { modality: order.order?.modality, priority: order.order?.priority });

    const validationErrors: string[] = [];
    const orderData = order.order || order;

    // Step 2: Validate required fields
    if (!orderData.modality) validationErrors.push('Missing modality');
    if (!orderData.bodyPart && !orderData.body_part) validationErrors.push('Missing body part');
    if (!orderData.clinicalIndication && !orderData.clinical_indication) validationErrors.push('Missing clinical indication');

    // Step 3: Check for contrast info on CT/MRI
    const modality = orderData.modality || '';
    if (['CT', 'MRI'].includes(modality) && !orderData.contrastRequired && !orderData.contrast_required) {
      validationErrors.push('Contrast requirement not specified for CT/MRI');
    }

    // Step 4: Check prior studies via PACS
    if (orderData.patientId || orderData.patient_id) {
      const patientId = orderData.patientId || orderData.patient_id;
      const priorsResult = await this.callMCPTool('pacs', 'check_prior_studies', {
        patient_id: patientId,
        modality: modality,
      }, task.workflowId);

      if (priorsResult.success && priorsResult.data?.hasPriors) {
        this.logReasoning(task.workflowId, `⚠️ Patient has recent prior studies for ${modality}`);
      }
    }

    // Step 5: Return validation result
    const isValid = validationErrors.length === 0;
    const status = isValid ? 'validated' : 'rejected';

    this.logReasoning(task.workflowId, `Order ${order_id}: ${status}`, { validationErrors });

    // Update order status in RIS
    await this.callMCPTool('ris', 'update_order_status', {
      order_id,
      status: isValid ? 'validated' : 'validation_failed',
    }, task.workflowId);

    await this.logAudit(task.workflowId, task.id, 'order_validated', {
      order_id,
      isValid,
      validationErrors,
    });

    return {
      order_id,
      isValid,
      validationErrors,
      status,
      order: orderData,
    };
  }
}
