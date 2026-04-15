import { z } from 'zod';
import { createMCPServer, connectMCPServer, simulateLatency } from './base';
import { mcpRegistry } from './registry';
import { db } from '../db/connection';
import { imagingOrders, patients } from '../db/schema';
import { eq, and } from 'drizzle-orm';

const SERVER_NAME = 'ris';
const LATENCY_MS = 100;

export async function initRISServer(): Promise<void> {
  const { server, config } = createMCPServer({
    name: SERVER_NAME,
    description: 'Radiology Information System — imaging orders and scheduling state',
    version: '1.0.0',
    simulatedLatencyMs: LATENCY_MS,
  });

  // Tool: get_imaging_order
  server.tool(
    'get_imaging_order',
    'Fetch an imaging order and patient details',
    { order_id: z.string() },
    async ({ order_id }) => {
      await simulateLatency(LATENCY_MS);
      const result = await db
        .select({
          order: imagingOrders,
          patientName: patients.name,
          patientDob: patients.dob,
        })
        .from(imagingOrders)
        .leftJoin(patients, eq(imagingOrders.patientId, patients.id))
        .where(eq(imagingOrders.id, order_id));

      if (!result.length) {
        return { content: [{ type: "text", text: JSON.stringify({ error: 'Order not found' }) }], isError: true };
      }
      return { content: [{ type: "text", text: JSON.stringify(result[0]) }] };
    }
  );

  // Tool: list_pending_orders
  server.tool(
    'list_pending_orders',
    'Fetch pending orders that need scheduling',
    { modality: z.string().optional() },
    async ({ modality }) => {
      await simulateLatency(LATENCY_MS);
      let query = db.select().from(imagingOrders).where(eq(imagingOrders.status, 'pending'));
      
      const result = await query;
      const filtered = modality ? result.filter(r => r.modality === modality) : result;

      return { content: [{ type: "text", text: JSON.stringify(filtered) }] };
    }
  );

  // Tool: update_order_status
  server.tool(
    'update_order_status',
    'Update status of an order',
    { order_id: z.string(), status: z.string() },
    async ({ order_id, status }) => {
      await simulateLatency(LATENCY_MS);
      await db.update(imagingOrders).set({ status }).where(eq(imagingOrders.id, order_id));
      return { content: [{ type: "text", text: JSON.stringify({ success: true, order_id, status }) }] };
    }
  );

  const { client } = await connectMCPServer(server, config);
  mcpRegistry.register(SERVER_NAME, { server, client, config });
}
