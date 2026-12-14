import { randomBytes, randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { env } from '../../config/env.js';
import { pool, withTransaction } from '../../config/db.js';
import { AppError } from '../../utils/appError.js';
import { sha256Hex } from '../../utils/hash.js';
import { logger } from '../../utils/logger.js';
import * as repo from './auth.repository.js';

// Compared against when the email is unknown so response time does not reveal which emails exist.
const DECOY_HASH = bcrypt.hashSync('decoy-password-for-timing', 10);

const refreshLifetimeMs = env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000;
export const refreshCookieMaxAgeMs = refreshLifetimeMs;

const publicUser = (u) => ({
  id: u.id,
  email: u.email,
  fullName: u.full_name,
  role: u.role,
  departmentId: u.department_id,
});

function signAccessToken(user) {
  return jwt.sign(
    { role: user.role, dept: user.department_id, email: user.email },
    env.JWT_ACCESS_SECRET,
    { subject: String(user.id), expiresIn: env.ACCESS_TOKEN_TTL_MIN * 60, algorithm: 'HS256' },
  );
}

async function mintRefreshToken(exec, userId, familyId) {
  const raw = randomBytes(32).toString('base64url');
  const id = await repo.insertRefreshToken(exec, {
    userId,
    familyId,
    tokenHash: sha256Hex(raw),
    expiresAt: new Date(Date.now() + refreshLifetimeMs),
  });
  return { raw, id };
}

export async function login({ email, password }) {
  const user = await repo.findUserByEmail(pool, email);
  const passwordOk = await bcrypt.compare(password, user?.password_hash ?? DECOY_HASH);
  if (!user || !passwordOk) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect.');
  }
  const refresh = await mintRefreshToken(pool, user.id, randomUUID());
  return { accessToken: signAccessToken(user), refreshToken: refresh.raw, user: publicUser(user) };
}

export async function refreshSession(rawToken) {
  if (!rawToken) throw new AppError(401, 'REFRESH_TOKEN_MISSING', 'No refresh token cookie was sent.');

  const outcome = await withTransaction(async (conn) => {
    const row = await repo.findRefreshTokenForUpdate(conn, sha256Hex(rawToken));
    if (!row) return { kind: 'unknown' };
    if (row.revoked_at) {
      // A rotated or logged-out token showing up again means it was copied. Kill the whole chain.
      await repo.revokeFamily(conn, row.family_id);
      return { kind: 'reused', userId: row.user_id };
    }
    if (row.expired) return { kind: 'expired' };
    const user = await repo.findUserById(conn, row.user_id);
    if (!user) return { kind: 'unknown' };
    const next = await mintRefreshToken(conn, user.id, row.family_id);
    await repo.revokeToken(conn, row.id, next.id);
    return { kind: 'ok', user, next };
  });

  if (outcome.kind === 'reused') {
    logger.warn('refresh_token_reuse_detected', { userId: outcome.userId });
    throw new AppError(401, 'REFRESH_TOKEN_REUSED', 'This refresh token was already used. Sign in again.');
  }
  if (outcome.kind !== 'ok') {
    throw new AppError(401, 'REFRESH_TOKEN_INVALID', 'Refresh token is invalid or expired. Sign in again.');
  }
  return { accessToken: signAccessToken(outcome.user), refreshToken: outcome.next.raw, user: publicUser(outcome.user) };
}

export async function logout(rawToken) {
  if (!rawToken) return;
  const familyId = await repo.findFamilyByTokenHash(pool, sha256Hex(rawToken));
  if (familyId) await repo.revokeFamily(pool, familyId);
}

export async function currentUser(userId) {
  const user = await repo.findUserById(pool, userId);
  if (!user) throw new AppError(401, 'INVALID_TOKEN', 'User no longer exists.');
  return publicUser(user);
}
