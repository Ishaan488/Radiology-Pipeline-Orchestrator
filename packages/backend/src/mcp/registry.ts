import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { MCPToolCallLog, MCPToolResult, MCPServerConfig } from './types';

interface RegisteredServer {
  server: McpServer;
  client: Client;
  config: MCPServerConfig;
}

type ToolCallListener = (log: MCPToolCallLog) => void;

class MCPRegistry {
  private servers: Map<string, RegisteredServer> = new Map();
  private toolCallListeners: ToolCallListener[] = [];
  private toolCallHistory: MCPToolCallLog[] = [];

  register(name: string, entry: RegisteredServer): void {
    if (this.servers.has(name)) {
      console.warn(`⚠️  MCP server "${name}" already registered, replacing.`);
    }
    this.servers.set(name, entry);
    console.log(`   📡 MCP registered: ${name} (${entry.config.description})`);
  }

  getServer(name: string): RegisteredServer | undefined {
    return this.servers.get(name);
  }

  listServers(): string[] {
    return Array.from(this.servers.keys());
  }

  async listTools(serverName: string): Promise<{ name: string; description?: string }[]> {
    const entry = this.servers.get(serverName);
    if (!entry) {
      throw new Error(`MCP server "${serverName}" not found`);
    }

    const result = await entry.client.listTools();
    return result.tools.map((t) => ({
      name: t.name,
      description: t.description,
    }));
  }

  async listAllTools(): Promise<{ server: string; name: string; description?: string }[]> {
    const allTools: { server: string; name: string; description?: string }[] = [];

    for (const [serverName, entry] of this.servers) {
      const result = await entry.client.listTools();
      for (const tool of result.tools) {
        allTools.push({
          server: serverName,
          name: tool.name,
          description: tool.description,
        });
      }
    }

    return allTools;
  }

  async callTool(
    serverName: string,
    toolName: string,
    args: Record<string, unknown>,
    context?: { calledBy?: string; workflowId?: string }
  ): Promise<MCPToolResult> {
    const entry = this.servers.get(serverName);
    if (!entry) {
      return {
        success: false,
        error: `MCP server "${serverName}" not found. Available: ${this.listServers().join(', ')}`,
      };
    }

    const startTime = Date.now();
    const callId = generateId();

    try {
      const result = await entry.client.callTool({
        name: toolName,
        arguments: args,
      });

      const durationMs = Date.now() - startTime;

      let data: Record<string, unknown> = {};
      if (result.content && Array.isArray(result.content)) {
        for (const item of result.content) {
          if (item.type === 'text') {
            try {
              data = JSON.parse(item.text as string);
            } catch {
              data = { text: item.text };
            }
          }
        }
      }

      const toolResult: MCPToolResult = result.isError
        ? { success: false, error: data.error as string || 'Tool returned error' }
        : { success: true, data };

      const log: MCPToolCallLog = {
        id: callId,
        server: serverName,
        tool: toolName,
        args,
        result: toolResult,
        durationMs,
        timestamp: new Date(),
        calledBy: context?.calledBy,
        workflowId: context?.workflowId,
      };

      this.toolCallHistory.push(log);
      this.notifyListeners(log);

      return toolResult;
    } catch (error) {
      const durationMs = Date.now() - startTime;
      const errorMsg = error instanceof Error ? error.message : 'Unknown error';

      const toolResult: MCPToolResult = {
        success: false,
        error: `MCP call failed: ${serverName}.${toolName} — ${errorMsg}`,
      };

      const log: MCPToolCallLog = {
        id: callId,
        server: serverName,
        tool: toolName,
        args,
        result: toolResult,
        durationMs,
        timestamp: new Date(),
        calledBy: context?.calledBy,
        workflowId: context?.workflowId,
      };

      this.toolCallHistory.push(log);
      this.notifyListeners(log);

      return toolResult;
    }
  }

  onToolCall(listener: ToolCallListener): void {
    this.toolCallListeners.push(listener);
  }

  getHistory(limit = 50): MCPToolCallLog[] {
    return this.toolCallHistory.slice(-limit);
  }

  getWorkflowHistory(workflowId: string): MCPToolCallLog[] {
    return this.toolCallHistory.filter((log) => log.workflowId === workflowId);
  }

  private notifyListeners(log: MCPToolCallLog): void {
    for (const listener of this.toolCallListeners) {
      try {
        listener(log);
      } catch (err) {
        console.error('Error in MCP tool call listener:', err);
      }
    }
  }
}

function generateId(): string {
  return `mcp_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
}

export const mcpRegistry = new MCPRegistry();
