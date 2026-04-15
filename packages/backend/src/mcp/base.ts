import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import type { MCPServerConfig } from './types';

export function createMCPServer(config: MCPServerConfig): {
  server: McpServer;
  config: MCPServerConfig;
} {
  const server = new McpServer({
    name: config.name,
    version: config.version,
  });

  return { server, config };
}

export async function connectMCPServer(
  server: McpServer,
  config: MCPServerConfig
): Promise<{
  server: McpServer;
  client: Client;
  config: MCPServerConfig;
}> {
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

  const client = new Client({
    name: `${config.name}-client`,
    version: config.version,
  });

  await server.server.connect(serverTransport);
  await client.connect(clientTransport);

  return { server, client, config };
}

export function simulateLatency(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}
