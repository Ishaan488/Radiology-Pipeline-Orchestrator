import { initRISServer } from './ris';
import { initPACSServer } from './pacs';
import { initScannerServer } from './scanner';
import { initAIInferenceServer } from './ai-inference';
import { initSchedulingServer } from './scheduling';
import { initReportingServer } from './reporting';
import { initNotificationServer } from './notification';

export async function initializeMCPServers(): Promise<void> {
  console.log('--- Initializing MCP Servers ---');
  await initRISServer();
  await initPACSServer();
  await initScannerServer();
  await initAIInferenceServer();
  await initSchedulingServer();
  await initReportingServer();
  await initNotificationServer();
  console.log('--- All MCP Servers Online ---\n');
}
