import 'dotenv/config';
import { z } from 'zod';

const defaultJwtSecret = 'test-secret-minimum-32-characters-long!!';

const envSchema = z
  .object({
    NODE_ENV: z
      .enum(['development', 'production', 'test'])
      .default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(3001),
    DATABASE_URL: z
      .string()
      .default('postgresql://kpfas:kpfas_dev@localhost:5432/kpfas_dev'),
    REDIS_URL: z.string().default('redis://localhost:6379'),
    JWT_SECRET: z.string().min(32).default(defaultJwtSecret),
    JWT_REFRESH_SECRET: z
      .string()
      .default('test-refresh-minimum-32-characters-long!'),
    ANTHROPIC_API_KEY: z.string().default('sk-ant-test-key-placeholder'),
    PARSER_SERVICE_URL: z.string().default('http://localhost:8001'),
    CORS_ORIGINS: z.string().default('http://localhost:5173'),
  })
  .superRefine((config, context) => {
    if (
      config.NODE_ENV === 'production' &&
      (config.JWT_SECRET === defaultJwtSecret ||
        config.JWT_SECRET.includes('replace-this'))
    ) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['JWT_SECRET'],
        message:
          'Set a unique JWT_SECRET of at least 32 characters in production.',
      });
    }
  });

export const env = envSchema.parse(process.env);
