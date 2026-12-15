export async function writeAudit(conn, { claimId, actorId, action, fromStatus = null, toStatus = null, detail = null }) {
  await conn.execute(
    `INSERT INTO audit_logs (claim_id, actor_id, action, from_status, to_status, detail)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [claimId, actorId, action, fromStatus, toStatus, detail ? JSON.stringify(detail) : null],
  );
}

export async function auditTrail(exec, claimId) {
  const [rows] = await exec.execute(
    `SELECT a.id, a.action, a.from_status, a.to_status, a.detail, a.created_at, u.full_name AS actor
       FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_id
      WHERE a.claim_id = ? ORDER BY a.id`,
    [claimId],
  );
  return rows;
}
