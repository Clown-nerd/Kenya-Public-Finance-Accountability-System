import Fastify from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import { env } from './lib/env.js';
import { healthRoutes } from './routes/health.js';

export async function buildApp() {
  const isTest = env.NODE_ENV === 'test';
  const isProd = env.NODE_ENV === 'production';

  const app = Fastify({
    logger: isTest
      ? false // Silence logs during tests
      : {
          level: isProd ? 'info' : 'debug',
          transport: !isProd
            ? { target: 'pino-pretty', options: { colorize: true } }
            : undefined,
        },
  });

  // Security headers
  await app.register(helmet, {
    contentSecurityPolicy: false, // API only, not serving HTML
  });

  // CORS — explicit origins only, no wildcard in any env
  await app.register(cors, {
    origin: env.CORS_ORIGINS.split(',').map((o) => o.trim()),
    credentials: true,
  });

  // Rate limiting on all routes by default
  await app.register(rateLimit, {
    max: 100,
    timeWindow: '1 minute',
    errorResponseBuilder: () => ({
      statusCode: 429,
      error: 'Too Many Requests',
      message: 'Rate limit exceeded. Please slow down.',
    }),
  });

  // Routes
  await app.register(healthRoutes, { prefix: '/api' });

  // Global error handler — never leak stack traces to clients
  app.setErrorHandler((error, _request, reply) => {
    app.log.error(error);
    const statusCode = error.statusCode ?? 500;
    reply.status(statusCode).send({
      statusCode,
      error: statusCode === 500 ? 'Internal Server Error' : error.name,
      message:
        statusCode === 500 ? 'An unexpected error occurred.' : error.message,
    });
  });

  return app;
}
