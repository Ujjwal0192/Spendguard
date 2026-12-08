import mysql from 'mysql2/promise';
import { env } from './env.js';
import { logger } from '../utils/logger.js';

export const pool = mysql.createPool({
  host: env.MYSQL_HOST,
  port: env.MYSQL_PORT,
  user: env.MYSQL_USER,
  password: env.MYSQL_PASSWORD,
  database: env.MYSQL_DATABASE,
  allowPublicKeyRetrieval: env.MYSQL_ALLOW_PUBLIC_KEY_RETRIEVAL,
  connectionLimit: env.MYSQL_POOL_SIZE,
  waitForConnections: true,
  queueLimit: 0,
  timezone: 'Z',
  dateStrings: true,
});

pool.on('connection', (conn) => {
  conn.query("SET time_zone = '+00:00'");
});

const MAX_ATTEMPTS = 3;

/**
 * Runs `work` inside one transaction. Deadlocks are retried because InnoDB
 * picks a victim and expects the caller to try again.
 */
export async function withTransaction(work, { isolation } = {}) {
  for (let attempt = 1; ; attempt += 1) {
    const conn = await pool.getConnection();
    try {
      if (isolation === 'READ COMMITTED') {
        await conn.query('SET TRANSACTION ISOLATION LEVEL READ COMMITTED');
      }
      await conn.beginTransaction();
      const result = await work(conn);
      await conn.commit();
      return result;
    } catch (err) {
      await conn.rollback().catch(() => {});
      if (err?.code === 'ER_LOCK_DEADLOCK' && attempt < MAX_ATTEMPTS) {
        logger.warn('transaction_deadlock_retry', { attempt });
        continue;
      }
      throw err;
    } finally {
      conn.release();
    }
  }
}

export async function pingDatabase() {
  const started = process.hrtime.bigint();
  await pool.query('SELECT 1');
  return Number(process.hrtime.bigint() - started) / 1e6;
}
