import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { randomUUID } from 'crypto';

import { initializeMCPServers } from './mcp/init';
import { a2aRouter } from './a2a/broker';
import mcpDebugRoutes from './routes/mcp-debug';
import { sseManager } from './sse/manager';

// --- Agents ---
import { IntakeAgent } from './agents/intake';
import { SchedulingAgent } from './agents/scheduling';
import { ScannerAgent } from './agents/scanner';
import { TriageAgent } from './agents/triage';
import { WorklistAgent } from './agents/worklist';
import { ExceptionAgent } from './agents/exception';
import { orchestratorAgent } from './agents/orchestrator';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 4000;

// --- Middleware ---
app.use(cors({
  origin: ['http://localhost:3000', 'http://127.0.0.1:3000'],
  credentials: true,
}));
app.use(express.json());

// --- Health Check ---
app.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'radiology-workflow-orchestrator',
    version: '0.1.0',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    connections: sseManager.getClientCount(),
  });
});

// ─── SSE Endpoints ──────────────────────────────────────────────────────────

app.get('/api/workflows/:id/stream', (req, res) => {
  const clientId = randomUUID();
  const workflowId = req.params.id;
  sseManager.addClient(clientId, workflowId, res);
});

app.get('/api/stream/global', (req, res) => {
  const clientId = randomUUID();
  sseManager.addClient(clientId, 'global', res);
});

// --- Routes ---
app.use(a2aRouter);
app.use('/api/mcp', mcpDebugRoutes);

// --- Start Server ---
async function start() {
  await initializeMCPServers();

  // Boot up A2A Agent Services
  console.log('--- Starting A2A Agent Services ---');
  new IntakeAgent().start();
  new SchedulingAgent().start();
  new ScannerAgent().start();
  new TriageAgent().start();
  new WorklistAgent().start();
  new ExceptionAgent().start();
  orchestratorAgent.start();
  console.log('--- A2A Agents Online ---\n');

  app.listen(PORT, () => {
    console.log(`🏥 Radiology Pipeline Orchestrator`);
    console.log(`   Server:        http://localhost:${PORT}`);
    console.log(`   Health:        http://localhost:${PORT}/health`);
    console.log(`   MCP Debug:     http://localhost:${PORT}/api/mcp/tools`);
    console.log(`   Agents:        http://localhost:${PORT}/api/a2a/agents`);
    console.log(`   Global SSE:    http://localhost:${PORT}/api/stream/global\n`);
  });
}

start().catch((err) => {
  console.error('❌ Failed to start server:', err);
  process.exit(1);
});

export default app;
