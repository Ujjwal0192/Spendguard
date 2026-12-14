export async function findUserByEmail(exec, email) {
  const [rows] = await exec.execute(
    'SELECT id, email, password_hash, full_name, role, department_id FROM users WHERE email = ?',
    [email],
  );
  return rows[0] ?? null;
}

export async function findUserById(exec, id) {
  const [rows] = await exec.execute(
    'SELECT id, email, full_name, role, department_id FROM users WHERE id = ?',
    [id],
  );
  return rows[0] ?? null;
}

export async function insertRefreshToken(exec, { userId, familyId, tokenHash, expiresAt }) {
  const [result] = await exec.execute(
    'INSERT INTO refresh_tokens (user_id, family_id, token_hash, expires_at) VALUES (?, ?, ?, ?)',
    [userId, familyId, tokenHash, expiresAt],
  );
  return result.insertId;
}

export async function findRefreshTokenForUpdate(conn, tokenHash) {
  const [rows] = await conn.execute(
    `SELECT id, user_id, family_id, revoked_at, (expires_at <= UTC_TIMESTAMP()) AS expired
       FROM refresh_tokens WHERE token_hash = ? FOR UPDATE`,
    [tokenHash],
  );
  return rows[0] ?? null;
}

export async function revokeToken(conn, id, replacedBy) {
  await conn.execute(
    'UPDATE refresh_tokens SET revoked_at = UTC_TIMESTAMP(), replaced_by = ? WHERE id = ?',
    [replacedBy, id],
  );
}

export async function revokeFamily(exec, familyId) {
  await exec.execute(
    'UPDATE refresh_tokens SET revoked_at = UTC_TIMESTAMP() WHERE family_id = ? AND revoked_at IS NULL',
    [familyId],
  );
}

export async function findFamilyByTokenHash(exec, tokenHash) {
  const [rows] = await exec.execute('SELECT family_id FROM refresh_tokens WHERE token_hash = ?', [tokenHash]);
  return rows[0]?.family_id ?? null;
}
