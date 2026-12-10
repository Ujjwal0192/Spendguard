import { CLAIM_COLUMNS } from '../claims/claims.repository.js';

export async function insertStep(conn, { claimId, actorId, decision, fromStatus, toStatus, remarks }) {
  await conn.execute(
    `INSERT INTO approval_steps (claim_id, actor_id, decision, from_status, to_status, remarks)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [claimId, actorId, decision, fromStatus, toStatus, remarks ?? null],
  );
}

export async function updateStatus(conn, id, status) {
  await conn.execute('UPDATE expense_claims SET status = ? WHERE id = ?', [status, id]);
}

/**
 * One indexed query per status, merged in memory. A single "status IN (...) ORDER BY id DESC" lets the
 * optimizer walk the primary key backwards, which is ~8x slower once pending rows are rare (see docs/02-db-design.md).
 */
export async function listQueue(exec, { statuses, departmentId, cursor, limit }) {
  const perStatus = await Promise.all(statuses.map(async (status) => {
    const where = ['c.status = ?'];
    const params = [status];
    if (departmentId) { where.push('c.department_id = ?'); params.push(departmentId); }
    if (cursor) { where.push('c.id < ?'); params.push(cursor); }
    const [rows] = await exec.execute(
      `SELECT ${CLAIM_COLUMNS} FROM expense_claims c JOIN users u ON u.id = c.user_id
        WHERE ${where.join(' AND ')} ORDER BY c.id DESC LIMIT ${Number(limit) + 1}`,
      params,
    );
    return rows;
  }));
  return perStatus.flat().sort((a, b) => b.id - a.id).slice(0, Number(limit) + 1);
}
