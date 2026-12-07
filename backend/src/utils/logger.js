import { env } from '../config/env.js';

const RANK = { debug: 10, info: 20, warn: 30, error: 40 };
const threshold = RANK[env.LOG_LEVEL] ?? RANK.info;

export function serializeError(err) {
  return { name: err?.name, message: err?.message, code: err?.code, stack: err?.stack };
}

function write(level, event, fields) {
  if (RANK[level] < threshold) return;
  const line = JSON.stringify({ ts: new Date().toISOString(), level, event, ...fields });
  (level === 'error' ? process.stderr : process.stdout).write(`${line}\n`);
}

export const logger = {
  debug: (event, fields) => write('debug', event, fields),
  info: (event, fields) => write('info', event, fields),
  warn: (event, fields) => write('warn', event, fields),
  error: (event, fields) => write('error', event, fields),
};
