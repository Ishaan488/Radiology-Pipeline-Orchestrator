import { z } from 'zod';
import { createMCPServer, connectMCPServer, simulateLatency } from './base';
import { mcpRegistry } from './registry';
import { db } from '../db/connection';
import { radiologists } from '../db/schema';
import { eq } from 'drizzle-orm';

const SERVER_NAME = 'reporting';
const LATENCY_MS = 100;

export async function initReportingServer(): Promise<void> {
  const { server, config } = createMCPServer({
    name: SERVER_NAME,
    description: 'Reporting & Worklist System — radiologist queue management',
    version: '1.0.0',
    simulatedLatencyMs: LATENCY_MS,
  });

  server.tool(
    'get_radiologist_worklist',
    'Fetch worklist queue for a radiologist',
    { radiologist_id: z.string() },
    async ({ radiologist_id }) => {
      await simulateLatency(LATENCY_MS);
      return { content: [{ type: "text", text: JSON.stringify({ queue: [] }) }] };
    }
  );

  server.tool(
    'assign_study',
    'Assign study to a radiologist',
    { order_id: z.string(), radiologist_id: z.string(), priority_score: z.number() },
    async ({ order_id, radiologist_id, priority_score }) => {
      await simulateLatency(LATENCY_MS);
      // Increment radiologist load
      const rads = await db.select().from(radiologists).where(eq(radiologists.id, radiologist_id));
      if(rads.length > 0) {
        await db.update(radiologists).set({ currentLoad: rads[0].currentLoad + 1 }).where(eq(radiologists.id, radiologist_id));
      }
      return { content: [{ type: "text", text: JSON.stringify({ success: true, assigned_to: radiologist_id, priority: priority_score }) }] };
    }
  );

  server.tool(
    'get_available_radiologists',
    'Get list of radiologists and current load',
    { subspecialty: z.string().optional() },
    async ({ subspecialty }) => {
      await simulateLatency(LATENCY_MS);
      let result = await db.select().from(radiologists);
      if (subspecialty) result = result.filter(r => r.subspecialty === subspecialty);
      return { content: [{ type: "text", text: JSON.stringify(result) }] };
    }
  );

  server.tool(
    'submit_report',
    'Submit final radiologist report',
    { order_id: z.string(), report_data: z.record(z.any()) },
    async ({ order_id, report_data }) => {
      await simulateLatency(LATENCY_MS);
      return { content: [{ type: "text", text: JSON.stringify({ success: true, order_id }) }] };
    }
  );

  const { client } = await connectMCPServer(server, config);
  mcpRegistry.register(SERVER_NAME, { server, client, config });
}
