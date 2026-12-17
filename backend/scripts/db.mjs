import { openConnection, readSchema } from './lib.mjs';

const TABLES = ['refresh_tokens', 'audit_logs', 'approval_steps', 'fingerprint_locks', 'expense_claims', 'policy_rules', 'users', 'departments'];
const command = process.argv[2];

if (!['apply', 'reset'].includes(command)) {
  process.stderr.write('Usage: node scripts/db.mjs <apply|reset>\n');
  process.exit(1);
}

const conn = await openConnection({ multipleStatements: true });
try {
  if (command === 'reset') {
    await conn.query('SET FOREIGN_KEY_CHECKS = 0');
    for (const table of TABLES) await conn.query(`DROP TABLE IF EXISTS ${table}`);
    await conn.query('SET FOREIGN_KEY_CHECKS = 1');
    process.stdout.write('Dropped all tables.\n');
  }
  await conn.query(readSchema());
  process.stdout.write('Schema applied.\n');
} catch (err) {
  process.stderr.write(`${command} failed: ${err.code ?? ''} ${err.message}\n`);
  if (err.code === 'ER_BINLOG_CREATE_ROUTINE_NEED_SUPER') {
    process.stderr.write('Start MySQL with --log-bin-trust-function-creators=1 (already set in docker-compose.yml).\n');
  }
  process.exitCode = 1;
} finally {
  await conn.end();
}
