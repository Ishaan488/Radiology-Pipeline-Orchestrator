import { z } from 'zod';
import { createMCPServer, connectMCPServer, simulateLatency } from './base';
import { mcpRegistry } from './registry';
import { db } from '../db/connection';
import { aiTriageResults } from '../db/schema';
import { randomUUID } from 'crypto';

const SERVER_NAME = 'ai_inference';
const LATENCY_MS = 600; // Simulated AI processing time

export async function initAIInferenceServer(): Promise<void> {
  const { server, config } = createMCPServer({
    name: SERVER_NAME,
    description: 'AI Triage Inference — run models on imaging studies',
    version: '1.0.0',
    simulatedLatencyMs: LATENCY_MS,
  });

  server.tool(
    'run_triage',
    'Run AI models to detect anomalies',
    { order_id: z.string(), modality: z.string(), body_part: z.string() },
    async ({ order_id, modality, body_part }) => {
      await simulateLatency(LATENCY_MS);
      
      // Mock logic: randomly decide if critical based on some seed or just probability
      const isUrgent = Math.random() > 0.8;
      const finding = isUrgent ? `Critical anomaly detected in ${body_part}` : `No acute findings in ${body_part}`;
      const urgencyLevel = isUrgent ? 'critical' : 'normal';
      const confidence = isUrgent ? 0.94 : 0.99;
      
      const insertData = {
        orderId: order_id,
        modelName: `${modality}-${body_part}-v2`,
        finding,
        confidence,
        urgencyLevel
      };
      
      const res = await db.insert(aiTriageResults).values(insertData).returning();

      return { content: [{ type: "text", text: JSON.stringify(res[0]) }] };
    }
  );

  server.tool(
    'list_available_models',
    'List supported AI models',
    { modality: z.string().optional() },
    async ({ modality }) => {
      await simulateLatency(100);
      return { content: [{ type: "text", text: JSON.stringify([{ model: 'CT-Head-v2', modality: 'CT' }, { model: 'XRAY-Chest-v4', modality: 'XRAY' }]) }] };
    }
  );

  const { client } = await connectMCPServer(server, config);
  mcpRegistry.register(SERVER_NAME, { server, client, config });
}
