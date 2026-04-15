import { z } from 'zod';
import { createMCPServer, connectMCPServer, simulateLatency } from './base';
import { mcpRegistry } from './registry';
import { db } from '../db/connection';
import { scanSlots, imagingOrders, scanners } from '../db/schema';
import { eq } from 'drizzle-orm';

const SERVER_NAME = 'scheduling';
const LATENCY_MS = 150;

export async function initSchedulingServer(): Promise<void> {
  const { server, config } = createMCPServer({
    name: SERVER_NAME,
    description: 'Scheduling System — find, book, and manage scan slots',
    version: '1.0.0',
    simulatedLatencyMs: LATENCY_MS,
  });

  server.tool(
    'get_available_slots',
    'Find available slots for a modality',
    { modality: z.string() },
    async ({ modality }) => {
      await simulateLatency(LATENCY_MS);
      // Mock logic: return a few dummy slots
      const slots = [
        { id: `slot_${Date.now()}_1`, time: new Date(Date.now() + 3600000).toISOString(), scannerId: 'CT-1' },
         { id: `slot_${Date.now()}_2`, time: new Date(Date.now() + 7200000).toISOString(), scannerId: 'CT-2' }
      ];
      return { content: [{ type: "text", text: JSON.stringify(slots) }] };
    }
  );

  server.tool(
    'book_slot',
    'Book a specific time slot for an order',
    { slot_id: z.string(), order_id: z.string(), scanner_id: z.string(), time: z.string() },
    async ({ slot_id, order_id, scanner_id, time }) => {
      await simulateLatency(LATENCY_MS);
      const res = await db.insert(scanSlots).values({
         orderId: order_id,
         scannerId: scanner_id,
         scheduledTime: new Date(time),
         durationMinutes: 30,
         status: 'booked'
      }).returning();
      
      await db.update(imagingOrders).set({ status: 'scheduled' }).where(eq(imagingOrders.id, order_id));

      return { content: [{ type: "text", text: JSON.stringify({ success: true, booking: res[0] }) }] };
    }
  );

  server.tool(
    'cancel_slot',
    'Cancel a booked slot',
    { slot_id: z.string() },
    async ({ slot_id }) => {
      await simulateLatency(LATENCY_MS);
      await db.update(scanSlots).set({ status: 'cancelled' }).where(eq(scanSlots.id, slot_id));
      return { content: [{ type: "text", text: JSON.stringify({ success: true, slot_id }) }] };
    }
  );

  server.tool(
    'bump_routine_for_stat',
    'Reschedule a routine case to make room for a STAT case',
    { scanner_id: z.string(), stat_order_id: z.string() },
    async ({ scanner_id, stat_order_id }) => {
      await simulateLatency(LATENCY_MS);
      return { content: [{ type: "text", text: JSON.stringify({ success: true, bumped_order_id: 'ORDER-999', new_slot_id: 'slot_999' }) }] };
    }
  );

  const { client } = await connectMCPServer(server, config);
  mcpRegistry.register(SERVER_NAME, { server, client, config });
}
