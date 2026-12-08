import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

const here = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(here, '../../../.env'), quiet: true });

const boolFlag = z.enum(['true', 'false']).default('false').transform((v) => v === 'true');
const perMinute = (fallback) => z.coerce.number().int().positive().default(fallback);

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(8080),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),

  MYSQL_HOST: z.string().default('127.0.0.1'),
  MYSQL_PORT: z.coerce.number().int().positive().default(3306),
  MYSQL_DATABASE: z.string().min(1),
  MYSQL_USER: z.string().min(1),
  MYSQL_PASSWORD: z.string().min(1),
  MYSQL_POOL_SIZE: z.coerce.number().int().positive().default(20),
  MYSQL_ALLOW_PUBLIC_KEY_RETRIEVAL: boolFlag,

  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
  ACCESS_TOKEN_TTL_MIN: z.coerce.number().int().positive().default(15),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(7),

  MANAGER_APPROVAL_LIMIT: z.coerce.number().positive().default(5000),

  RATE_LIMIT_IP_PER_MIN: perMinute(300),
  RATE_LIMIT_LOGIN_PER_MIN: perMinute(10),
  RATE_LIMIT_WRITE_PER_MIN: perMinute(30),
  RATE_LIMIT_DECISION_PER_MIN: perMinute(60),
  RATE_LIMIT_EXPORT_PER_MIN: perMinute(5),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  const problems = parsed.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`).join('\n');
  process.stderr.write(`Invalid environment configuration:\n${problems}\n`);
  process.exit(1);
}

export const env = Object.freeze({
  ...parsed.data,
  isProduction: parsed.data.NODE_ENV === 'production',
  managerLimitCents: Math.round(parsed.data.MANAGER_APPROVAL_LIMIT * 100),
});
