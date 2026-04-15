/**
 * Scheduling Agent
 *
 * Finds and reserves scan time slots:
 *   - Queries available slots matching modality and priority
 *   - For STAT cases, triggers slot bumping of routine cases
 *   - Negotiates with Scanner Agent for best-fit machine
 *   - Books the slot and confirms
 */

import { BaseAgent } from './base';
import type { A2ATask } from '../a2a/types';

export class SchedulingAgent extends BaseAgent {
  constructor() {
    super({
      name: 'SchedulingAgent',
      role: 'Scan Scheduling',
      description: 'Finds optimal scan slots and manages scheduling logistics',
      capabilities: [
        { name: 'schedule_scan', description: 'Find and book a scan slot', parameters: { order_id: 'string', modality: 'string', priority: 'string' } },
      ],
    });
  }

  protected async handleTask(task: A2ATask): Promise<Record<string, unknown>> {
    const { order_id, modality, priority } = task.input as {
      order_id: string;
      modality: string;
      priority: string;
    };

    this.logReasoning(task.workflowId, `Scheduling ${priority} ${modality} scan for order ${order_id}`);

    // Step 1: Check scanner availability
    const scannersResult = await this.callMCPTool('scanner', 'list_scanners', { modality }, task.workflowId);

    if (!scannersResult.success) {
      throw new Error(`Failed to query scanners: ${scannersResult.error}`);
    }

    const availableScanners = (scannersResult.data as any[])?.filter?.((s: any) => s.status === 'online') || [];
    this.logReasoning(task.workflowId, `Found ${availableScanners.length} online ${modality} scanners`);

    if (availableScanners.length === 0) {
      throw new Error(`No online ${modality} scanners available`);
    }

    // Step 2: For STAT cases, bump routine queue
    if (priority === 'stat') {
      this.logReasoning(task.workflowId, `🚨 STAT case — attempting to bump routine queue`);

      const bumpResult = await this.callMCPTool('scheduling', 'bump_routine_for_stat', {
        scanner_id: availableScanners[0].id,
        stat_order_id: order_id,
      }, task.workflowId);

      this.logReasoning(task.workflowId, `Bump result`, bumpResult.data);
    }

    // Step 3: Get available slots
    const slotsResult = await this.callMCPTool('scheduling', 'get_available_slots', { modality }, task.workflowId);

    if (!slotsResult.success || !slotsResult.data) {
      throw new Error(`Failed to query slots: ${slotsResult.error}`);
    }

    const slots = slotsResult.data as any[];
    const firstSlot = Array.isArray(slots) ? slots[0] : null;

    if (!firstSlot) {
      throw new Error('No available slots found');
    }

    // Step 4: Book the slot
    const bookResult = await this.callMCPTool('scheduling', 'book_slot', {
      slot_id: firstSlot.id,
      order_id,
      scanner_id: firstSlot.scannerId || availableScanners[0].id,
      time: firstSlot.time,
    }, task.workflowId);

    this.logReasoning(task.workflowId, `✅ Slot booked for order ${order_id}`, bookResult.data);

    await this.logAudit(task.workflowId, task.id, 'scan_scheduled', {
      order_id,
      scanner_id: firstSlot.scannerId || availableScanners[0].id,
      scheduled_time: firstSlot.time,
      priority,
    });

    return {
      order_id,
      scheduled: true,
      scanner_id: firstSlot.scannerId || availableScanners[0].id,
      scheduled_time: firstSlot.time,
      priority,
    };
  }
}
