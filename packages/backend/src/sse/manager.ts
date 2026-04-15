import { Response } from 'express';

interface SSEClient {
  id: string;
  workflowId: string; // 'global' or a specific workflow UUID
  res: Response;
}

class SSEManager {
  private clients: SSEClient[] = [];

  /**
   * Add a new client to the SSE registry.
   */
  addClient(id: string, workflowId: string, res: Response): void {
    // Set headers for SSE
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
      'Access-Control-Allow-Origin': '*',
    });

    // Send a keep-alive comment every 30 seconds
    const keepAlive = setInterval(() => {
      res.write(': keep-alive\n\n');
    }, 30000);

    const client: SSEClient = { id, workflowId, res };
    this.clients.push(client);

    // Initial connection message
    this.sendToClient(client, 'connected', { 
      clientId: id, 
      workflowId, 
      timestamp: new Date().toISOString() 
    });

    console.log(`🔌 [SSE] Client connected: ${id} (workflow: ${workflowId})`);

    // Clean up on disconnect
    res.on('close', () => {
      clearInterval(keepAlive);
      this.clients = this.clients.filter(c => c.id !== id);
      console.log(`🔌 [SSE] Client disconnected: ${id}`);
    });
  }

  /**
   * Broadcast an event to all clients subscribed to a specific workflow (or 'global').
   */
  broadcastToWorkflow(workflowId: string, event: string, data: any): void {
    const targets = this.clients.filter(c => c.workflowId === workflowId || c.workflowId === 'global');
    for (const client of targets) {
      this.sendToClient(client, event, data);
    }
  }

  /**
   * Broadcast an event to ALL connected clients regardless of subscription.
   */
  broadcastToAll(event: string, data: any): void {
    for (const client of this.clients) {
      this.sendToClient(client, event, data);
    }
  }

  getClientCount(): number {
    return this.clients.length;
  }

  private sendToClient(client: SSEClient, event: string, data: any): void {
    client.res.write(`event: ${event}\n`);
    client.res.write(`data: ${JSON.stringify(data)}\n\n`);
  }
}

export const sseManager = new SSEManager();
