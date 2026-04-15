export interface MCPToolResult {
  success: boolean;
  data?: Record<string, unknown>;
  error?: string;
}

export interface MCPServerConfig {
  name: string;
  description: string;
  version: string;
  simulatedLatencyMs?: number;
}

export interface MCPToolDefinition {
  name: string;
  description: string;
  server: string;
  parameters: Record<string, unknown>;
}

export interface MCPToolCallLog {
  id: string;
  server: string;
  tool: string;
  args: Record<string, unknown>;
  result: MCPToolResult;
  durationMs: number;
  timestamp: Date;
  calledBy?: string;
  workflowId?: string;
}
