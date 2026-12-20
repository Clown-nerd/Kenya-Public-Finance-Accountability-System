/**
 * Health endpoint tests.
 *
 * Liveness (/health) — no external dependencies, always runs.
 * Readiness (/health/ready) — calls real services, only runs when
 * INTEGRATION_TESTS=1 is set (i.e., docker compose is up).
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { buildApp } from '../src/app.js';
import type { FastifyInstance } from 'fastify';

describe('GET /api/health (liveness)', () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    app = await buildApp();
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
  });

  it('returns 200 with ok status', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/health',
    });

    expect(response.statusCode).toBe(200);

    const body = response.json<{
      status: string;
      service: string;
      timestamp: string;
    }>();
    expect(body.status).toBe('ok');
    expect(body.service).toBe('kpfas-api');
    expect(typeof body.timestamp).toBe('string');
    expect(new Date(body.timestamp).toISOString()).toBe(body.timestamp);
  });

  it('responds within 200ms', async () => {
    const start = Date.now();
    await app.inject({ method: 'GET', url: '/api/health' });
    expect(Date.now() - start).toBeLessThan(200);
  });
});

const INTEGRATION = process.env['INTEGRATION_TESTS'] === '1';

describe.skipIf(!INTEGRATION)(
  'GET /api/health/ready (readiness — requires docker compose up)',
  () => {
    let app: FastifyInstance;

    beforeAll(async () => {
      app = await buildApp();
      await app.ready();
    });

    afterAll(async () => {
      await app.close();
    });

    it('returns 200 when all services are up', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/api/health/ready',
      });

      expect(response.statusCode).toBe(200);

      const body = response.json<{
        status: string;
        checks: Record<string, string>;
      }>();
      expect(body.status).toBe('ready');
      expect(body.checks['database']).toBe('ok');
      expect(body.checks['redis']).toBe('ok');
      expect(body.checks['parser']).toBe('ok');
    });
  },
);
