import Fastify from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import jwt from '@fastify/jwt';
import postgres from 'postgres';
import { env } from './lib/env.js';
import { healthRoutes } from './routes/health.js';
import { dataRoutes } from './routes/data.js';
import { reviewRoutes } from './routes/review.js';

export async function buildApp(database?: postgres.Sql) {
  const isTest = env.NODE_ENV === 'test';
  const isProd = env.NODE_ENV === 'production';
  const sql = database ?? postgres(env.DATABASE_URL);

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

  await app.register(jwt, { secret: env.JWT_SECRET });

  await app.register(swagger, {
    openapi: {
      info: {
        title: 'KPFAS public data and reviewer API',
        description:
          'Read-only public-finance data and authenticated human-review actions.',
        version: '1.0.0',
      },
      tags: [
        { name: 'Public data', description: 'Read-only data endpoints' },
        {
          name: 'Reviewer actions',
          description: 'Authenticated human review workflow',
        },
      ],
      components: {
        securitySchemes: {
          bearerAuth: {
            type: 'http',
            scheme: 'bearer',
            bearerFormat: 'JWT',
          },
        },
      },
    },
  });
  await app.register(swaggerUi, { routePrefix: '/documentation' });

  // Routes
  await app.register(healthRoutes, { prefix: '/api' });
  await app.register(dataRoutes(sql), { prefix: '/api' });
  await app.register(reviewRoutes(sql), { prefix: '/api' });

  if (!database) {
    app.addHook('onClose', async () => {
      await sql.end();
    });
  }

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
