import { Router } from 'express';
import { mcpRegistry } from '../mcp/registry';

const router = Router();

router.get('/servers', (_req, res) => {
  res.json({
    servers: mcpRegistry.listServers(),
  });
});

router.get('/tools', async (_req, res) => {
  try {
    const allTools = await mcpRegistry.listAllTools();
    res.json({ tools: allTools, count: allTools.length });
  } catch (error) {
    res.status(500).json({ error: String(error) });
  }
});

router.post('/test', async (req, res) => {
  const { server, tool, args } = req.body;

  if (!server || !tool) {
    res.status(400).json({ error: 'Missing server or tool parameter' });
    return;
  }

  try {
    const result = await mcpRegistry.callTool(server, tool, args || {});
    res.json(result);
  } catch (error) {
    res.status(500).json({ error: String(error) });
  }
});

export default router;
