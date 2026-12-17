import { openConnection } from './lib.mjs';

const conn = await openConnection();
const [[alice]] = await conn.query("SELECT id, department_id FROM users WHERE email = 'alice.eng@company.test'");
const [[total]] = await conn.query('SELECT COUNT(*) AS rows_in_table FROM expense_claims');

const MANAGER_STATUSES = "('PENDING_MANAGER','FLAGGED')";
const FINANCE_STATUSES = "('PENDING_FINANCE','APPROVED')";

const queries = [
  ['Manager queue as shipped (one query per status, department scoped)',
    `SELECT c.id FROM expense_claims c WHERE c.status = 'PENDING_MANAGER' AND c.department_id = ${alice.department_id} ORDER BY c.id DESC LIMIT 51`],
  ['Finance queue as shipped (one query per status)',
    "SELECT c.id FROM expense_claims c WHERE c.status = 'PENDING_FINANCE' ORDER BY c.id DESC LIMIT 51"],
  ['NOT USED: manager queue as a single status IN (...) query',
    `SELECT c.id FROM expense_claims c WHERE c.status IN ${MANAGER_STATUSES} AND c.department_id = ${alice.department_id} ORDER BY c.id DESC LIMIT 51`],
  ['NOT USED: finance queue as a single status IN (...) query',
    `SELECT c.id FROM expense_claims c WHERE c.status IN ${FINANCE_STATUSES} ORDER BY c.id DESC LIMIT 51`],
  ['Employee "my claims" list',
    `SELECT c.id FROM expense_claims c WHERE c.user_id = ${alice.id} ORDER BY c.id DESC LIMIT 51`],
  ['Manager department list without a status filter',
    `SELECT c.id FROM expense_claims c WHERE c.department_id = ${alice.department_id} ORDER BY c.id DESC LIMIT 51`],
  ['Finance filtered list (status + category)',
    "SELECT c.id FROM expense_claims c WHERE c.status = 'APPROVED' AND c.category = 'MEALS' ORDER BY c.id DESC LIMIT 51"],
  ['Duplicate lookup at submit time',
    `SELECT id FROM expense_claims WHERE user_id = ${alice.id} AND fingerprint = REPEAT('a', 64) AND id <> 0
       AND status NOT IN ('DRAFT','REJECTED') AND expense_date BETWEEN DATE_SUB('2026-12-01', INTERVAL 7 DAY) AND DATE_ADD('2026-12-01', INTERVAL 7 DAY) LIMIT 1`],
];

process.stdout.write(`expense_claims rows: ${total.rows_in_table}\n\n`);
for (const [label, sql] of queries) {
  const [plan] = await conn.query(`EXPLAIN ${sql}`);
  process.stdout.write(`${label}\n`);
  for (const row of plan) {
    process.stdout.write(`  type=${row.type}  key=${row.key}  rows~${row.rows}  filtered=${row.filtered}%  Extra=${row.Extra ?? '-'}\n`);
  }
  process.stdout.write('\n');
}
await conn.end();
