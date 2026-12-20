import 'dotenv/config';
import postgres from 'postgres';
import { env } from '../apps/api/src/lib/env.js';
import { enqueueDetection } from '../apps/api/src/jobs/detection.js';
import { runDetection } from '../apps/api/src/detection/runner.js';

if (process.argv.includes('--enqueue')) {
  try {
    console.info(`Queued anomaly detection job ${await enqueueDetection()}`);
  } catch (error) {
    console.error('Could not enqueue anomaly detection:', error);
    process.exitCode = 1;
  }
} else {
  const sql = postgres(env.DATABASE_URL);
  try {
    console.info(JSON.stringify(await runDetection(sql), null, 2));
  } catch (error) {
    console.error('Anomaly detection failed:', error);
    process.exitCode = 1;
  } finally {
    await sql.end();
  }
}
