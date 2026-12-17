import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { USERS, startTestServer } from './helpers.mjs';

describe('per-user and per-route rate limits', () => {
  let t;
  let alice; let bob; let finance;
  before(async () => {
    t = await startTestServer({ RATE_LIMIT_WRITE_PER_MIN: '5', RATE_LIMIT_EXPORT_PER_MIN: '2' });
    [alice, bob, finance] = await Promise.all([USERS.alice, USERS.bob, USERS.finance].map(t.login));
  });
  after(() => t.close());

  test('claim writes are limited per user, so one user hitting the limit does not block another', async () => {
    const codes = [];
    for (let i = 0; i < 7; i += 1) {
      codes.push((await t.call('POST', '/claims', { token: alice.token, body: t.claimPayload({ action: 'DRAFT' }) })).status);
    }
    assert.deepEqual(codes, [201, 201, 201, 201, 201, 429, 429]);
    const blocked = await t.call('POST', '/claims', { token: alice.token, body: t.claimPayload({ action: 'DRAFT' }) });
    assert.equal(blocked.body.error.code, 'RATE_LIMITED');
    assert.ok(blocked.body.error.details.retryAfterSeconds > 0);

    const other = await t.call('POST', '/claims', { token: bob.token, body: t.claimPayload({ action: 'DRAFT' }) });
    assert.equal(other.status, 201);
  });

  test('reads are not affected by the write limit', async () => {
    assert.equal((await t.call('GET', '/claims', { token: alice.token })).status, 200);
  });

  test('the CSV export route has its own, stricter limit', async () => {
    const codes = [];
    for (let i = 0; i < 3; i += 1) codes.push((await t.call('GET', '/reports/export.csv', { token: finance.token })).status);
    assert.deepEqual(codes, [200, 200, 429]);
  });
});
