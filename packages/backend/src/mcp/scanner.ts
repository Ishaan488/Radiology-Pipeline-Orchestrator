import { z } from 'zod';
import { createMCPServer, connectMCPServer, simulateLatency } from './base';
import { mcpRegistry } from './registry';
import { db } from '../db/connection';
import { scanners, scanSlots } from '../db/schema';
import { eq } from 'drizzle-orm';

const SERVER_NAME = 'scanner';
const LATENCY_MS = 50;

export async function initScannerServer(): Promise<void> {
  const { server, config } = createMCPServer({
    name: SERVER_NAME,
    description: 'Scanner Fleet Management — hardware status and allocation',
    version: '1.0.0',
    simulatedLatencyMs: LATENCY_MS,
  });

  server.tool(
    'list_scanners',
    'List all scanners and their status',
    { modality: z.string().optional() },
    async ({ modality }) => {
      await simulateLatency(LATENCY_MS);
      let result = await db.select().from(scanners);
      if (modality) result = result.filter(s => s.modality === modality);
      return { content: [{ type: "text", text: JSON.stringify(result) }] };
    }
  );

  server.tool(
    'get_scanner_status',
    'Get detailed status of a specific scanner',
    { scanner_id: z.string() },
    async ({ scanner_id }) => {
      await simulateLatency(LATENCY_MS);
      const result = await db.select().from(scanners).where(eq(scanners.id, scanner_id));
      if (!result.length) return { content: [{ type: "text", text: JSON.stringify({ error: 'Scanner not found' }) }], isError: true };
      
      const slots = await db.select().from(scanSlots).where(eq(scanSlots.scannerId, scanner_id));
      return { content: [{ type: "text", text: JSON.stringify({ scanner: result[0], active_queue: slots }) }] };
    }
  );

  server.tool(
    'report_scanner_event',
    'Report hardware events (e.g. failure, offline, maintenance)',
    { scanner_id: z.string(), event_type: z.string(), details: z.string().optional() },
    async ({ scanner_id, event_type, details }) => {
      await simulateLatency(LATENCY_MS);
      const newStatus = event_type === 'failure' ? 'offline' : event_type === 'recovered' ? 'online' : 'busy';
      await db.update(scanners).set({ status: newStatus, lastHeartbeat: new Date() }).where(eq(scanners.id, scanner_id));
      return { content: [{ type: "text", text: JSON.stringify({ success: true, scanner_id, status: newStatus }) }] };
    }
  );

  const { client } = await connectMCPServer(server, config);
  mcpRegistry.register(SERVER_NAME, { server, client, config });
}
