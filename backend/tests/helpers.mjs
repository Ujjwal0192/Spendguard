import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

export const USERS = {
  alice: 'alice.eng@company.test',
  bob: 'bob.eng@company.test',
  carol: 'carol.sales@company.test',
  managerEng: 'manager.eng@company.test',
  managerSales: 'manager.sales@company.test',
  finance: 'finance@company.test',
};

export const today = () => new Date().toISOString().slice(0, 10);
export const daysAgo = (n) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);

/** Starts the real app on a random port against the real MySQL from .env. Overrides apply before config loads. */
export async function startTestServer(overrides = {}) {
  Object.assign(process.env, {
    LOG_LEVEL: 'error',
    RATE_LIMIT_IP_PER_MIN: '100000',
    RATE_LIMIT_WRITE_PER_MIN: '100000',
    RATE_LIMIT_DECISION_PER_MIN: '100000',
    RATE_LIMIT_LOGIN_PER_MIN: '1000',
    RATE_LIMIT_EXPORT_PER_MIN: '1000',
    ...overrides,
  });
  const { createApp } = await import('../src/app.js');
  const { pool } = await import('../src/config/db.js');
  const password = process.env.SEED_DEMO_PASSWORD;
  assert.ok(password, 'SEED_DEMO_PASSWORD must be set in .env (and users seeded with npm run seed)');

  const server = await new Promise((resolve) => {
    const s = createApp().listen(0, '127.0.0.1', () => resolve(s));
  });
  const base = `http://127.0.0.1:${server.address().port}/api/v1`;

  async function call(method, path, { token, body, headers } = {}) {
    const res = await fetch(base + path, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* csv or empty body */ }
    return { status: res.status, body: json, text, headers: res.headers };
  }

  async function login(email) {
    const res = await call('POST', '/auth/login', { body: { email, password } });
    assert.equal(res.status, 200, `login failed for ${email}: ${res.text}`);
    const cookieHeader = res.headers.getSetCookie().find((c) => c.startsWith('sg_refresh='));
    return {
      token: res.body.data.accessToken,
      user: res.body.data.user,
      cookieHeader,
      refreshCookie: cookieHeader?.split(';')[0],
    };
  }

  const claimPayload = (overrides2 = {}) => ({
    title: 'Test expense',
    merchantName: `Merchant ${randomUUID().slice(0, 8)}`,
    category: 'MEALS',
    amount: 250,
    expenseDate: today(),
    action: 'SUBMIT',
    ...overrides2,
  });

  async function close() {
    await new Promise((resolve) => server.close(resolve));
    await pool.end();
  }

  return { base, call, login, claimPayload, pool, close };
}
