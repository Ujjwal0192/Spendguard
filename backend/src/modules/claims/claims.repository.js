export const CLAIM_COLUMNS = `c.id, c.user_id, c.department_id, c.title, c.merchant_name, c.category, c.amount,
  c.expense_date, c.receipt_url, c.policy_flags, c.status, c.submitted_at, c.created_at, u.full_name AS submitted_by`;

export async function listRules(exec) {
  const [rows] = await exec.execute(
    'SELECT category, max_amount, receipt_required_above, duplicate_window_days FROM policy_rules ORDER BY category',
  );
  return rows;
}

export async function findRule(exec, category) {
  const [rows] = await exec.execute(
    'SELECT category, max_amount, receipt_required_above, duplicate_window_days FROM policy_rules WHERE category = ?',
    [category],
  );
  return rows[0] ?? null;
}

// Single-statement upsert takes an exclusive lock immediately; INSERT IGNORE + SELECT ... FOR UPDATE can deadlock.
export async function lockFingerprint(conn, fingerprint) {
  await conn.execute(
    'INSERT INTO fingerprint_locks (fingerprint) VALUES (?) ON DUPLICATE KEY UPDATE touched_at = CURRENT_TIMESTAMP',
    [fingerprint],
  );
}

export async function findDuplicate(conn, { userId, fingerprint, expenseDate, windowDays, excludeId }) {
  const [rows] = await conn.execute(
    `SELECT id FROM expense_claims
      WHERE user_id = ? AND fingerprint = ? AND id <> ?
        AND status NOT IN ('DRAFT', 'REJECTED')
        AND expense_date BETWEEN DATE_SUB(?, INTERVAL ? DAY) AND DATE_ADD(?, INTERVAL ? DAY)
      LIMIT 1`,
    [userId, fingerprint, excludeId, expenseDate, windowDays, expenseDate, windowDays],
  );
  return rows.length > 0;
}

export async function insertClaim(conn, c) {
  const [result] = await conn.execute(
    `INSERT INTO expense_claims
       (user_id, department_id, title, merchant_name, merchant_normalized, category, amount, expense_date,
        receipt_url, fingerprint, policy_flags, status, submitted_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [c.userId, c.departmentId, c.title, c.merchantName, c.merchantNormalized, c.category, c.amount,
      c.expenseDate, c.receiptUrl, c.fingerprint, JSON.stringify(c.policyFlags), c.status, c.submittedAt],
  );
  return result.insertId;
}

export async function findClaimForUpdate(conn, id) {
  const [rows] = await conn.execute(
    `SELECT id, user_id, department_id, merchant_normalized, category, amount, expense_date,
            receipt_url, fingerprint, status
       FROM expense_claims WHERE id = ? FOR UPDATE`,
    [id],
  );
  return rows[0] ?? null;
}

export async function findClaimDetail(exec, id) {
  const [rows] = await exec.execute(
    `SELECT ${CLAIM_COLUMNS} FROM expense_claims c JOIN users u ON u.id = c.user_id WHERE c.id = ?`,
    [id],
  );
  return rows[0] ?? null;
}

export async function markSubmitted(conn, { id, status, policyFlags }) {
  await conn.execute(
    'UPDATE expense_claims SET status = ?, policy_flags = ?, submitted_at = UTC_TIMESTAMP() WHERE id = ?',
    [status, JSON.stringify(policyFlags), id],
  );
}

const escapeLike = (text) => text.replace(/[\\%_]/g, (ch) => `\\${ch}`);

export function buildScopeWhere({ scope, filters = {}, cursor }) {
  const where = [];
  const params = [];
  if (scope.userId) { where.push('c.user_id = ?'); params.push(scope.userId); }
  if (scope.departmentId) { where.push('c.department_id = ?'); params.push(scope.departmentId); }
  if (filters.status) { where.push('c.status = ?'); params.push(filters.status); }
  if (filters.category) { where.push('c.category = ?'); params.push(filters.category); }
  if (filters.from) { where.push('c.expense_date >= ?'); params.push(filters.from); }
  if (filters.to) { where.push('c.expense_date <= ?'); params.push(filters.to); }
  if (filters.claimId) { where.push('c.id = ?'); params.push(filters.claimId); }
  if (filters.merchantPrefix) { where.push('c.merchant_normalized LIKE ?'); params.push(`${escapeLike(filters.merchantPrefix)}%`); }
  if (cursor) { where.push('c.id < ?'); params.push(cursor); }
  return { clause: where.length ? `WHERE ${where.join(' AND ')}` : '', params };
}

export async function listClaims(exec, { scope, filters, cursor, limit }) {
  const { clause, params } = buildScopeWhere({ scope, filters, cursor });
  const [rows] = await exec.execute(
    `SELECT ${CLAIM_COLUMNS} FROM expense_claims c JOIN users u ON u.id = c.user_id
      ${clause} ORDER BY c.id DESC LIMIT ${Number(limit) + 1}`,
    params,
  );
  return rows;
}
