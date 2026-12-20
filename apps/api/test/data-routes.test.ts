import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';

describe('read-only API routes', () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    app = await buildApp();
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
  });

  it('rejects invalid pagination and export formats with 400', async () => {
    const invalidPage = await app.inject({
      method: 'GET',
      url: '/api/ministries?page=0',
    });
    expect(invalidPage.statusCode).toBe(400);

    const invalidFormat = await app.inject({
      method: 'GET',
      url: '/api/anomalies?format=xml',
    });
    expect(invalidFormat.statusCode).toBe(400);
  });

  it('validates evidence endpoint ids', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/anomalies/not-an-id',
    });
    expect(response.statusCode).toBe(400);
  });

  it('requires authentication and senior reviewer permission to escalate', async () => {
    const unauthenticated = await app.inject({
      method: 'PATCH',
      url: '/api/anomalies/1/status',
      payload: { status: 'reviewed', reason: 'Reviewing the source records.' },
    });
    expect(unauthenticated.statusCode).toBe(401);

    const reviewerToken = app.jwt.sign(
      { role: 'reviewer' },
      { sub: 'synthetic-reviewer' },
    );
    const forbiddenEscalation = await app.inject({
      method: 'PATCH',
      url: '/api/anomalies/1/status',
      headers: { authorization: `Bearer ${reviewerToken}` },
      payload: {
        status: 'escalated',
        reason: 'Escalation requires senior role.',
      },
    });
    expect(forbiddenEscalation.statusCode).toBe(403);
  });

  it('publishes the generated OpenAPI document', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/documentation/json',
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().paths['/api/ministries']).toBeDefined();
    expect(response.json().paths['/api/anomalies/{id}']).toBeDefined();
    expect(response.json().paths['/api/anomalies/{id}/status']).toBeDefined();
  });
});
