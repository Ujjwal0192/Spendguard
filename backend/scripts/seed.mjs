import bcrypt from 'bcryptjs';
import { computeFingerprint, normalizeMerchant } from '../src/utils/hash.js';
import { openConnection, requireDemoPassword } from './lib.mjs';

const DEPARTMENTS = ['Engineering', 'Sales', 'Finance'];

const POLICY_RULES = [
  ['MEALS', 800, 300, 7],
  ['TRAVEL', 5000, 500, 7],
  ['SOFTWARE', 3500, 500, 14],
  ['EQUIPMENT', 15000, 1000, 30],
  ['OTHER', 2000, 400, 7],
];

const DEMO_USERS = [
  ['alice.eng@company.test', 'Alice Rao', 'EMPLOYEE', 'Engineering'],
  ['bob.eng@company.test', 'Bob Iyer', 'EMPLOYEE', 'Engineering'],
  ['carol.sales@company.test', 'Carol Das', 'EMPLOYEE', 'Sales'],
  ['manager.eng@company.test', 'Meera Nair', 'MANAGER', 'Engineering'],
  ['manager.sales@company.test', 'Sameer Khan', 'MANAGER', 'Sales'],
  ['finance@company.test', 'Farah Ali', 'FINANCE', 'Finance'],
];

// Shaped like a real system: most claims are old and settled, few are waiting on someone.
const BENCH_STATUS_MIX = [
  ['PENDING_MANAGER', 2], ['FLAGGED', 1], ['PENDING_FINANCE', 1], ['APPROVED', 2],
  ['REIMBURSED', 80], ['REJECTED', 9], ['DRAFT', 5],
];
const MERCHANTS = ['Blue Tokai', 'Uber', 'Ola', 'Swiggy', 'Zomato', 'Indigo', 'AWS', 'GitHub', 'Figma', 'Dell Store',
  'Apple Store', 'Staples', 'Amazon Business', 'Taj Hotels', 'Ibis', 'Cafe Coffee Day', 'Starbucks', 'Notion', 'Slack', 'Zoom'];
const CATEGORIES = POLICY_RULES.map((r) => r[0]);

const args = process.argv.slice(2);
const argValue = (flag) => {
  const at = args.indexOf(flag);
  return at === -1 ? null : args[at + 1];
};

const pick = (list) => list[Math.floor(Math.random() * list.length)];
function pickStatus() {
  let roll = Math.random() * 100;
  for (const [status, weight] of BENCH_STATUS_MIX) {
    if ((roll -= weight) < 0) return status;
  }
  return 'APPROVED';
}
const isoDaysAgo = (days) => new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);

async function seedReferenceData(conn) {
  const password = requireDemoPassword();
  for (const name of DEPARTMENTS) await conn.execute('INSERT IGNORE INTO departments (name) VALUES (?)', [name]);
  for (const rule of POLICY_RULES) {
    await conn.execute(
      `INSERT INTO policy_rules (category, max_amount, receipt_required_above, duplicate_window_days) VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE max_amount = VALUES(max_amount), receipt_required_above = VALUES(receipt_required_above),
         duplicate_window_days = VALUES(duplicate_window_days)`,
      rule,
    );
  }
  const [deptRows] = await conn.query('SELECT id, name FROM departments');
  const deptId = Object.fromEntries(deptRows.map((d) => [d.name, d.id]));
  const hash = await bcrypt.hash(password, 10);
  for (const [email, fullName, role, dept] of DEMO_USERS) {
    await conn.execute(
      `INSERT INTO users (email, password_hash, full_name, role, department_id) VALUES (?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE password_hash = VALUES(password_hash), full_name = VALUES(full_name),
         role = VALUES(role), department_id = VALUES(department_id)`,
      [email, hash, fullName, role, deptId[dept]],
    );
  }
  process.stdout.write(`Reference data ready: ${DEPARTMENTS.length} departments, ${POLICY_RULES.length} policy rules, ${DEMO_USERS.length} users.\n`);
}

async function seedBenchmarkClaims(conn, targetRows) {
  const [[{ existing }]] = await conn.query("SELECT COUNT(*) AS existing FROM expense_claims WHERE title LIKE 'BENCH %'");
  const missing = targetRows - Number(existing);
  if (missing <= 0) {
    process.stdout.write(`Benchmark rows already at ${existing}; nothing to add.\n`);
    return;
  }
  const [employees] = await conn.query("SELECT id, department_id FROM users WHERE role = 'EMPLOYEE'");
  const started = Date.now();
  for (let done = 0; done < missing; done += 1000) {
    const batch = [];
    for (let i = 0; i < Math.min(1000, missing - done); i += 1) {
      const employee = pick(employees);
      const merchant = pick(MERCHANTS);
      const cents = (50 + Math.floor(Math.random() * 3950)) * 100 + pick([0, 50]);
      const status = pickStatus();
      const date = isoDaysAgo(Math.floor(Math.random() * 365));
      batch.push([
        employee.id, employee.department_id, `BENCH ${existing + done + i + 1}`, merchant, normalizeMerchant(merchant),
        pick(CATEGORIES), (cents / 100).toFixed(2), date, null,
        computeFingerprint(employee.id, normalizeMerchant(merchant), cents), '[]', status,
        status === 'DRAFT' ? null : `${date} 09:00:00`,
      ]);
    }
    await conn.query(
      `INSERT INTO expense_claims (user_id, department_id, title, merchant_name, merchant_normalized, category,
         amount, expense_date, receipt_url, fingerprint, policy_flags, status, submitted_at) VALUES ?`,
      [batch],
    );
  }
  process.stdout.write(`Inserted ${missing} benchmark rows in ${((Date.now() - started) / 1000).toFixed(2)}s.\n`);
}

const conn = await openConnection();
try {
  if (args.includes('--clean-bench')) {
    const [result] = await conn.query("DELETE FROM expense_claims WHERE title LIKE 'BENCH %'");
    process.stdout.write(`Removed ${result.affectedRows} benchmark rows.\n`);
  } else {
    await seedReferenceData(conn);
    const rows = Number(argValue('--rows') ?? 0);
    if (rows > 0) await seedBenchmarkClaims(conn, rows);
  }
} finally {
  await conn.end();
}
