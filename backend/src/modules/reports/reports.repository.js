import { buildScopeWhere } from '../claims/claims.repository.js';

export async function totalsByStatus(exec, scope) {
  const { clause, params } = buildScopeWhere({ scope });
  const [rows] = await exec.execute(
    `SELECT c.status, COUNT(*) AS claims, SUM(c.amount) AS total FROM expense_claims c ${clause} GROUP BY c.status`,
    params,
  );
  return rows;
}

export async function spendByCategory(exec, scope) {
  const { clause, params } = buildScopeWhere({ scope });
  const joiner = clause ? `${clause} AND` : 'WHERE';
  const [rows] = await exec.execute(
    `SELECT c.category, COUNT(*) AS claims, SUM(c.amount) AS total FROM expense_claims c
      ${joiner} c.status IN ('APPROVED', 'REIMBURSED') GROUP BY c.category ORDER BY total DESC`,
    params,
  );
  return rows;
}

export async function exportRows(exec, { scope, filters, limit }) {
  const { clause, params } = buildScopeWhere({ scope, filters });
  const [rows] = await exec.execute(
    `SELECT c.id, u.full_name AS submitted_by, d.name AS department, c.title, c.merchant_name, c.category,
            c.amount, c.expense_date, c.status, c.policy_flags
       FROM expense_claims c
       JOIN users u ON u.id = c.user_id
       JOIN departments d ON d.id = c.department_id
      ${clause} ORDER BY c.id DESC LIMIT ${Number(limit)}`,
    params,
  );
  return rows;
}
