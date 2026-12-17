import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';
import { env } from '../src/config/env.js';

export const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export function openConnection({ multipleStatements = false } = {}) {
  return mysql.createConnection({
    host: env.MYSQL_HOST,
    port: env.MYSQL_PORT,
    user: env.MYSQL_USER,
    password: env.MYSQL_PASSWORD,
    database: env.MYSQL_DATABASE,
    allowPublicKeyRetrieval: env.MYSQL_ALLOW_PUBLIC_KEY_RETRIEVAL,
    multipleStatements,
    timezone: 'Z',
    dateStrings: true,
  });
}

export const readSchema = () => fs.readFileSync(path.join(repoRoot, 'database/schema.sql'), 'utf8');

export function requireDemoPassword() {
  const value = process.env.SEED_DEMO_PASSWORD;
  if (!value || value.length < 8) {
    process.stderr.write('Set SEED_DEMO_PASSWORD (min 8 chars) in .env before seeding or testing.\n');
    process.exit(1);
  }
  return value;
}
