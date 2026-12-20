import { Queue, Worker, type ConnectionOptions } from 'bullmq';
import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { env } from '../lib/env.js';
import { runDetection } from '../detection/runner.js';

export const DETECTION_QUEUE_NAME = 'kpfas-anomaly-detection';

function redisConnection(): ConnectionOptions {
  const url = new URL(env.REDIS_URL);
  if (url.protocol !== 'redis:' && url.protocol !== 'rediss:') {
    throw new Error('REDIS_URL must use the redis:// or rediss:// protocol');
  }
  const database = url.pathname.slice(1);
  const port = url.port ? Number(url.port) : 6379;

  return {
    host: url.hostname,
    port,
    ...(url.username ? { username: decodeURIComponent(url.username) } : {}),
    ...(url.password ? { password: decodeURIComponent(url.password) } : {}),
    ...(database ? { db: Number(database) } : {}),
    ...(url.protocol === 'rediss:' ? { tls: {} } : {}),
  };
}

export function createDetectionQueue(): Queue {
  return new Queue(DETECTION_QUEUE_NAME, { connection: redisConnection() });
}

export async function enqueueDetection(): Promise<string> {
  const queue = createDetectionQueue();
  try {
    const job = await queue.add(
      'run-detection',
      {},
      { jobId: `detection-${randomUUID()}` },
    );
    if (!job.id) {
      throw new Error('Queued anomaly detection job has no job id');
    }
    return job.id;
  } finally {
    await queue.close();
  }
}

export function createDetectionWorker(sql: postgres.Sql): Worker {
  return new Worker(
    DETECTION_QUEUE_NAME,
    async (job) => {
      if (job.name !== 'run-detection') {
        throw new Error(`Unknown detection job: ${job.name}`);
      }
      return runDetection(sql);
    },
    { connection: redisConnection() },
  );
}
