import { pool } from '../../config/db.js';
import { formatClaimCode } from '../../utils/claimCode.js';
import { csvLine } from '../../utils/csv.js';
import * as repo from './reports.repository.js';

const EXPORT_ROW_LIMIT = 5000;
const scopeFor = (user) => (user.role === 'MANAGER' ? { departmentId: user.departmentId } : {});

export async function spendSummary(user) {
  const scope = scopeFor(user);
  const [byStatus, byCategory] = await Promise.all([repo.totalsByStatus(pool, scope), repo.spendByCategory(pool, scope)]);
  const shape = (r) => ({ claims: Number(r.claims), total: r.total ?? '0.00' });
  return {
    byStatus: byStatus.map((r) => ({ status: r.status, ...shape(r) })),
    approvedSpendByCategory: byCategory.map((r) => ({ category: r.category, ...shape(r) })),
  };
}

export async function claimsCsv(user, filters) {
  const rows = await repo.exportRows(pool, { scope: scopeFor(user), filters, limit: EXPORT_ROW_LIMIT });
  const header = ['claim_code', 'submitted_by', 'department', 'title', 'merchant', 'category', 'amount', 'expense_date', 'status', 'policy_flags'];
  const lines = rows.map((r) => csvLine([
    formatClaimCode(r.id), r.submitted_by, r.department, r.title, r.merchant_name, r.category,
    r.amount, r.expense_date, r.status, (r.policy_flags ?? []).join(' '),
  ]));
  return { csv: [csvLine(header), ...lines].join('\r\n') + '\r\n', rowCount: rows.length };
}
