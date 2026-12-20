import { buildApp } from './app.js';
import { env } from './lib/env.js';

const app = await buildApp();

try {
  await app.listen({ host: '0.0.0.0', port: env.PORT });
} catch (error) {
  app.log.error(error);
  await app.close();
  process.exitCode = 1;
}
