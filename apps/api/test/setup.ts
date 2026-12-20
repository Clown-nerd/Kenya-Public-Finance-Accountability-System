/**
 * This file is loaded by Vitest before any test module imports.
 * Sets required environment variables so env.ts validation passes
 * without needing real services or a .env file.
 */
process.env['NODE_ENV'] ??= 'test';
process.env['DATABASE_URL'] ??=
  'postgresql://kpfas:kpfas_dev@localhost:5432/kpfas_dev';
process.env['REDIS_URL'] ??= 'redis://localhost:6379';
process.env['JWT_SECRET'] ??= 'test-secret-minimum-32-characters-long!!';
process.env['JWT_REFRESH_SECRET'] ??=
  'test-refresh-minimum-32-characters-long!';
process.env['ANTHROPIC_API_KEY'] ??= 'sk-ant-test-key-placeholder';
process.env['PARSER_SERVICE_URL'] ??= 'http://localhost:8001';
process.env['CORS_ORIGINS'] ??= 'http://localhost:5173';
process.env['SCRAPER_DELAY_MS'] ??= '0';
