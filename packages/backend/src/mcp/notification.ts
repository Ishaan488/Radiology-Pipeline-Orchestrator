import { z } from 'zod';
import { createMCPServer, connectMCPServer, simulateLatency } from './base';
import { mcpRegistry } from './registry';

const SERVER_NAME = 'notification';
const LATENCY_MS = 50;

export async function initNotificationServer(): Promise<void> {
  const { server, config } = createMCPServer({
    name: SERVER_NAME,
    description: 'Notification and Escalation Gateway',
    version: '1.0.0',
    simulatedLatencyMs: LATENCY_MS,
  });

  server.tool(
    'send_alert',
    'Send an alert to a recipient',
    { recipient: z.string(), channel: z.string(), message: z.string(), urgency: z.string() },
    async ({ recipient, channel, message, urgency }) => {
      await simulateLatency(LATENCY_MS);
      console.log(`[ALERT] -> ${recipient} via ${channel}: ${message}`);
      return { content: [{ type: "text", text: JSON.stringify({ success: true, status: 'delivered' }) }] };
    }
  );

  server.tool(
    'send_escalation',
    'Send a system escalation requires human intervention',
    { target_role: z.string(), workflow_id: z.string(), reason: z.string() },
    async ({ target_role, workflow_id, reason }) => {
      await simulateLatency(LATENCY_MS);
      console.log(`[ESCALATION] -> ${target_role} for WF ${workflow_id}: ${reason}`);
      return { content: [{ type: "text", text: JSON.stringify({ success: true, acknowledged: true }) }] };
    }
  );

  const { client } = await connectMCPServer(server, config);
  mcpRegistry.register(SERVER_NAME, { server, client, config });
}
