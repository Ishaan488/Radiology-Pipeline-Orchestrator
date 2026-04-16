/**
 * Scanner Heartbeat Simulator
 *
 * Periodically updates scanner status to simulate a live hardware fleet.
 * - Sends heartbeats every 30 seconds
 * - Occasionally simulates random failures (configurable probability)
 * - Broadcasts status changes via SSE
 */

import { db } from '../db/connection';
import { scanners } from '../db/schema';
import { eq } from 'drizzle-orm';
import { sseManager } from '../sse/manager';
import { a2aBroker } from '../a2a/broker';
import { randomUUID } from 'crypto';

const HEARTBEAT_INTERVAL_MS = 30_000; // 30 seconds
const FAILURE_PROBABILITY = 0.02;     // 2% chance per heartbeat per scanner
const RECOVERY_PROBABILITY = 0.3;    // 30% chance an offline scanner recovers

let heartbeatTimer: NodeJS.Timeout | null = null;

export function startHeartbeatSimulator(): void {
  if (heartbeatTimer) {
    console.log('⚠️  Heartbeat simulator already running');
    return;
  }

  console.log(`   💓 Scanner Heartbeat Simulator started (interval: ${HEARTBEAT_INTERVAL_MS / 1000}s)`);

  heartbeatTimer = setInterval(async () => {
    try {
      const allScanners = await db.select().from(scanners);

      for (const scanner of allScanners) {
        const now = new Date();

        if (scanner.status === 'online') {
          // Small chance of failure
          if (Math.random() < FAILURE_PROBABILITY) {
            await db.update(scanners).set({
              status: 'offline',
              lastHeartbeat: now,
            }).where(eq(scanners.id, scanner.id));

            console.log(`💔 [HEARTBEAT] Scanner ${scanner.id} went OFFLINE`);

            sseManager.broadcastToAll('scanner_status_change', {
              scanner_id: scanner.id,
              previous_status: 'online',
              new_status: 'offline',
              timestamp: now.toISOString(),
            });

            // Trigger exception flow for the failure
            a2aBroker.emit(`task:ScannerAgent`, {
              id: randomUUID(),
              workflowId: randomUUID(),
              fromAgent: 'HeartbeatSimulator',
              toAgent: 'ScannerAgent',
              type: 'report_scanner_failure',
              input: { scanner_id: scanner.id },
              status: 'pending',
              priority: 10,
              createdAt: now,
              updatedAt: now,
            });
          } else {
            // Normal heartbeat
            await db.update(scanners).set({
              lastHeartbeat: now,
            }).where(eq(scanners.id, scanner.id));
          }
        } else if (scanner.status === 'offline') {
          // Chance of recovery
          if (Math.random() < RECOVERY_PROBABILITY) {
            await db.update(scanners).set({
              status: 'online',
              lastHeartbeat: now,
            }).where(eq(scanners.id, scanner.id));

            console.log(`💚 [HEARTBEAT] Scanner ${scanner.id} RECOVERED`);

            sseManager.broadcastToAll('scanner_status_change', {
              scanner_id: scanner.id,
              previous_status: 'offline',
              new_status: 'online',
              timestamp: now.toISOString(),
            });
          }
        }
      }
    } catch (error) {
      console.error('[HEARTBEAT] Error:', error);
    }
  }, HEARTBEAT_INTERVAL_MS);
}

export function stopHeartbeatSimulator(): void {
  if (heartbeatTimer) {
    clearInterval(heartbeatTimer);
    heartbeatTimer = null;
    console.log('💓 Scanner Heartbeat Simulator stopped');
  }
}
