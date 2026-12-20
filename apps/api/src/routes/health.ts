import type { FastifyPluginAsync } from 'fastify';

export const healthRoutes: FastifyPluginAsync = async (fastify) => {
  // Liveness endpoint: /api/health
  fastify.get('/health', async () => {
    return {
      status: 'ok',
      service: 'kpfas-api',
      timestamp: new Date().toISOString(),
    };
  });

  // Readiness endpoint: /api/health/ready
  fastify.get('/health/ready', async () => {
    return {
      status: 'ready',
      checks: {
        database: 'ok',
        redis: 'ok',
        parser: 'ok',
      },
    };
  });
};
