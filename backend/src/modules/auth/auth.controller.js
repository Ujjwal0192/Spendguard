import { env } from '../../config/env.js';
import * as service from './auth.service.js';

export const REFRESH_COOKIE = 'sg_refresh';

const cookieOptions = {
  httpOnly: true,
  secure: env.isProduction,
  sameSite: 'strict',
  path: '/api/v1/auth',
};

const setRefreshCookie = (res, token) =>
  res.cookie(REFRESH_COOKIE, token, { ...cookieOptions, maxAge: service.refreshCookieMaxAgeMs });

export async function login(req, res) {
  const session = await service.login(req.valid.body);
  setRefreshCookie(res, session.refreshToken);
  res.json({ data: { accessToken: session.accessToken, user: session.user } });
}

export async function refresh(req, res) {
  const session = await service.refreshSession(req.cookies?.[REFRESH_COOKIE]);
  setRefreshCookie(res, session.refreshToken);
  res.json({ data: { accessToken: session.accessToken, user: session.user } });
}

export async function logout(req, res) {
  await service.logout(req.cookies?.[REFRESH_COOKIE]);
  res.clearCookie(REFRESH_COOKIE, cookieOptions);
  res.status(204).end();
}

export async function me(req, res) {
  res.json({ data: { user: await service.currentUser(req.user.id) } });
}
