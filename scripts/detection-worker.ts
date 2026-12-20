import 'dotenv/config';
import postgres from 'postgres';
import { env } from '../apps/api/src/lib/env.js';
import { createDetectionWorker } from '../apps/api/src/jobs/detection.js';

const sql = postgres(env.DATABASE_URL);
const worker = createDetectionWorker(sql);

worker.on('completed', (job, result) => {
  console.info(`Detection job ${job.id} completed`, result);
});
worker.on('failed', (job, error) => {
  console.error(`Detection job ${job?.id ?? 'unknown'} failed`, error);
});
worker.on('error', (error) => {
  console.error('Detection worker error:', error);
});

async function shutdown(): Promise<void> {
  await worker.close();
  await sql.end();
}

process.once('SIGINT', () => {
  void shutdown().catch((error: unknown) => {
    console.error('Detection worker shutdown failed:', error);
    process.exitCode = 1;
  });
});
process.once('SIGTERM', () => {
  void shutdown().catch((error: unknown) => {
    console.error('Detection worker shutdown failed:', error);
    process.exitCode = 1;
  });
});

console.info('Anomaly detection worker is ready');
