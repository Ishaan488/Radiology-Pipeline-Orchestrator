import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { randomUUID } from 'crypto';

import { initializeMCPServers } from './mcp/init';
import { a2aRouter } from './a2a/broker';
import mcpDebugRoutes from './routes/mcp-debug';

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
  });
});

// --- Routes ---
app.use(a2aRouter);
app.use('/api/mcp', mcpDebugRoutes);

// --- Start Server ---
async function start() {
  await initializeMCPServers();

  app.listen(PORT, () => {
    console.log(`🏥 Radiology Pipeline Orchestrator API`);
    console.log(`   Server:        http://localhost:${PORT}`);
    console.log(`   Health:        http://localhost:${PORT}/health`);
    console.log(`   MCP Debug:     http://localhost:${PORT}/api/mcp/tools`);
  });
}

start().catch((err) => {
  console.error('❌ Failed to start server:', err);
  process.exit(1);
});

export default app;
