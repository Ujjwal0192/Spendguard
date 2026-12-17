import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { randomUUID } from 'node:crypto';
import { USERS, startTestServer } from './helpers.mjs';

describe('authentication, refresh rotation and rate limiting', () => {
  let t;
  before(async () => { t = await startTestServer({ RATE_LIMIT_LOGIN_PER_MIN: '8' }); });
  after(() => t.close());

  const csrf = { 'X-Requested-With': 'XMLHttpRequest' };
  const refresh = (session, headers = csrf) =>
    t.call('POST', '/auth/refresh', { headers: { ...headers, Cookie: session.refreshCookie } });

  test('login returns an access token in the body and the refresh token only in an HttpOnly cookie', async () => {
    const session = await t.login(USERS.alice);
    assert.ok(session.token);
    assert.match(session.cookieHeader, /HttpOnly/i);
    assert.match(session.cookieHeader, /SameSite=Strict/i);
    assert.match(session.cookieHeader, /Path=\/api\/v1\/auth/i);
    const raw = await t.call('POST', '/auth/login', { body: { email: USERS.alice, password: process.env.SEED_DEMO_PASSWORD } });
    assert.equal(raw.text.includes('sg_refresh'), false);
  });

  test('wrong password and unknown email give the same 401', async () => {
    const wrong = await t.call('POST', '/auth/login', { body: { email: USERS.alice, password: 'wrong-password' } });
    const unknown = await t.call('POST', '/auth/login', { body: { email: 'nobody@company.test', password: 'wrong-password' } });
    assert.equal(wrong.status, 401);
    assert.equal(unknown.status, 401);
    assert.equal(wrong.body.error.code, 'INVALID_CREDENTIALS');
    assert.equal(unknown.body.error.message, wrong.body.error.message);
  });

  test('protected routes reject missing and tampered tokens', async () => {
    const { token } = await t.login(USERS.alice);
    assert.equal((await t.call('GET', '/auth/me')).status, 401);
    assert.equal((await t.call('GET', '/auth/me', { token: `${token}x` })).status, 401);
    assert.equal((await t.call('GET', '/auth/me', { token })).status, 200);
  });

  test('refresh needs the CSRF header, then rotates the token', async () => {
    const session = await t.login(USERS.alice);
    assert.equal((await refresh(session, {})).status, 403);
    const rotated = await refresh(session);
    assert.equal(rotated.status, 200);
    const newCookie = rotated.headers.getSetCookie().find((c) => c.startsWith('sg_refresh=')).split(';')[0];
    assert.notEqual(newCookie, session.refreshCookie);
    assert.ok(rotated.body.data.accessToken);
  });

  test('reusing an already-rotated refresh token is rejected and kills the whole token family', async () => {
    const session = await t.login(USERS.alice);
    const rotated = await refresh(session);
    const newSession = { refreshCookie: rotated.headers.getSetCookie().find((c) => c.startsWith('sg_refresh=')).split(';')[0] };

    const replay = await refresh(session);
    assert.equal(replay.status, 401);
    assert.equal(replay.body.error.code, 'REFRESH_TOKEN_REUSED');

    const afterReplay = await refresh(newSession);
    assert.equal(afterReplay.status, 401, 'the legitimate newer token must also be dead after reuse is detected');
  });

  test('logout revokes the token; the old cookie no longer refreshes', async () => {
    const session = await t.login(USERS.bob);
    assert.equal((await t.call('POST', '/auth/logout', { headers: { Cookie: session.refreshCookie } })).status, 403);
    const out = await t.call('POST', '/auth/logout', { headers: { ...csrf, Cookie: session.refreshCookie } });
    assert.equal(out.status, 204);
    assert.equal((await refresh(session)).status, 401);
  });

  test('login is rate limited per IP and email: the 9th attempt in a minute gets 429', async () => {
    const email = `ratelimit-${randomUUID().slice(0, 8)}@company.test`;
    const codes = [];
    for (let i = 0; i < 10; i += 1) {
      codes.push((await t.call('POST', '/auth/login', { body: { email, password: 'wrong-password' } })).status);
    }
    assert.deepEqual(codes, [401, 401, 401, 401, 401, 401, 401, 401, 429, 429]);
  });
});
