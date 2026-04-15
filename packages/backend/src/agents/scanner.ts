/**
 * Scanner Agent
 *
 * Monitors the scanner fleet and matches study requirements:
 *   - Tracks live scanner status (online/offline/busy/maintenance)
 *   - Matches study requirements to scanner capabilities
 *   - Detects scanner failures and notifies Exception Agent
 *   - Reports scanner utilization metrics
 */

import { BaseAgent } from './base';
import type { A2ATask } from '../a2a/types';

export class ScannerAgent extends BaseAgent {
  constructor() {
    super({
      name: 'ScannerAgent',
      role: 'Scanner Fleet Management',
      description: 'Monitors scanner hardware status and matches capabilities to study requirements',
      capabilities: [
        { name: 'check_scanner_capability', description: 'Check if a scanner meets study requirements', parameters: { scanner_id: 'string', requirements: 'object' } },
        { name: 'report_scanner_failure', description: 'Handle a scanner going offline', parameters: { scanner_id: 'string' } },
      ],
    });
  }

  protected async handleTask(task: A2ATask): Promise<Record<string, unknown>> {
    switch (task.type) {
      case 'check_scanner_capability':
        return this.handleCapabilityCheck(task);
      case 'report_scanner_failure':
        return this.handleScannerFailure(task);
      case 'get_fleet_status':
        return this.handleFleetStatus(task);
      default:
        return this.handleCapabilityCheck(task);
    }
  }

  private async handleCapabilityCheck(task: A2ATask): Promise<Record<string, unknown>> {
    const { scanner_id, modality } = task.input as { scanner_id?: string; modality?: string };

    this.logReasoning(task.workflowId, `Checking scanner capabilities for ${modality || scanner_id}`);

    if (scanner_id) {
      const statusResult = await this.callMCPTool('scanner', 'get_scanner_status', { scanner_id }, task.workflowId);
      return { scanner_id, ...statusResult.data };
    }

    // List all scanners for the modality
    const scannersResult = await this.callMCPTool('scanner', 'list_scanners', { modality: modality || '' }, task.workflowId);

    if (!scannersResult.success) {
      throw new Error(`Failed to query scanners: ${scannersResult.error}`);
    }

    const allScanners = scannersResult.data as any[];
    const online = Array.isArray(allScanners) ? allScanners.filter((s: any) => s.status === 'online') : [];
    const offline = Array.isArray(allScanners) ? allScanners.filter((s: any) => s.status !== 'online') : [];

    this.logReasoning(task.workflowId, `Fleet status: ${online.length} online, ${offline.length} offline`);

    return {
      total: Array.isArray(allScanners) ? allScanners.length : 0,
      online: online.length,
      offline: offline.length,
      scanners: allScanners,
    };
  }

  private async handleScannerFailure(task: A2ATask): Promise<Record<string, unknown>> {
    const { scanner_id } = task.input as { scanner_id: string };

    this.logReasoning(task.workflowId, `🚨 Scanner failure reported: ${scanner_id}`);

    // Report the event
    const reportResult = await this.callMCPTool('scanner', 'report_scanner_event', {
      scanner_id,
      event_type: 'failure',
      details: 'Scanner reported offline by monitoring',
    }, task.workflowId);

    // Escalate to Exception Agent for affected cases redistribution
    this.sendA2ATask('ExceptionAgent', 'scanner_failure', {
      scanner_id,
      event: reportResult.data,
    }, task.workflowId, 10);

    await this.logAudit(task.workflowId, task.id, 'scanner_failure_detected', { scanner_id });

    return {
      scanner_id,
      status: 'offline',
      escalated: true,
    };
  }

  private async handleFleetStatus(task: A2ATask): Promise<Record<string, unknown>> {
    this.logReasoning(task.workflowId, `Fetching full fleet status`);

    const result = await this.callMCPTool('scanner', 'list_scanners', {}, task.workflowId);
    return { fleet: result.data };
  }
}
