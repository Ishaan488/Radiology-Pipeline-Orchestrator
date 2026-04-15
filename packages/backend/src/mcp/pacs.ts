import { z } from 'zod';
import { createMCPServer, connectMCPServer, simulateLatency } from './base';
import { mcpRegistry } from './registry';

const SERVER_NAME = 'pacs';
const LATENCY_MS = 200;

// Simulated in-memory storage for POC
const pacsStore = new Map<string, any>();

export async function initPACSServer(): Promise<void> {
  const { server, config } = createMCPServer({
    name: SERVER_NAME,
    description: 'Picture Archiving and Communication System — image storage and retrieval',
    version: '1.0.0',
    simulatedLatencyMs: LATENCY_MS,
  });

  server.tool(
    'store_study',
    'Store a completed imaging study',
    { order_id: z.string(), metadata: z.record(z.any()) },
    async ({ order_id, metadata }) => {
      await simulateLatency(LATENCY_MS);
      const studyId = `study_${Date.now()}`;
      pacsStore.set(studyId, { order_id, metadata, status: 'available', timestamp: new Date() });
      return { content: [{ type: "text", text: JSON.stringify({ study_id: studyId, success: true }) }] };
    }
  );

  server.tool(
    'get_study',
    'Fetch study metadata',
    { study_id: z.string() },
    async ({ study_id }) => {
      await simulateLatency(LATENCY_MS);
      const study = pacsStore.get(study_id);
      if (!study) {
         return { content: [{ type: "text", text: JSON.stringify({ error: 'Study not found' }) }], isError: true };
      }
      return { content: [{ type: "text", text: JSON.stringify(study) }] };
    }
  );

  // Mock checking prior studies
  server.tool(
    'check_prior_studies',
    'Check if patient has recent priors',
    { patient_id: z.string(), modality: z.string() },
    async ({ patient_id, modality }) => {
      await simulateLatency(LATENCY_MS);
      // For POC, just return empty priors
      return { content: [{ type: "text", text: JSON.stringify({ priors: [], hasPriors: false }) }] };
    }
  );

  const { client } = await connectMCPServer(server, config);
  mcpRegistry.register(SERVER_NAME, { server, client, config });
}
