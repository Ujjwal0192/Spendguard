import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { randomUUID } from 'node:crypto';
import { USERS, startTestServer } from './helpers.mjs';

const tally = (responses, pick) => responses.reduce((acc, r) => {
  const key = pick(r);
  acc[key] = (acc[key] ?? 0) + 1;
  return acc;
}, {});

describe('concurrency on real MySQL InnoDB', () => {
  let t;
  let alice; let bob; let carol; let managerEng;

  before(async () => {
    t = await startTestServer();
    [alice, bob, carol, managerEng] = await Promise.all(
      [USERS.alice, USERS.bob, USERS.carol, USERS.managerEng].map(t.login),
    );
  });
  after(() => t.close());

  const submit = (who, payload) => t.call('POST', '/claims', { token: who.token, body: payload });

  test('50 parallel approvals of one claim: exactly 1 succeeds, 49 get 409, one step row is written', async () => {
    const claim = (await submit(alice, t.claimPayload())).body.data.claim;
    const started = performance.now();
    const responses = await Promise.all(Array.from({ length: 50 }, () =>
      t.call('PATCH', `/approvals/${claim.id}/decision`, { token: managerEng.token, body: { decision: 'APPROVE' } })));
    const elapsedMs = Math.round(performance.now() - started);

    assert.deepEqual(tally(responses, (r) => r.status), { 200: 1, 409: 49 });
    const [[{ steps }]] = await t.pool.query('SELECT COUNT(*) AS steps FROM approval_steps WHERE claim_id = ?', [claim.id]);
    const [[{ audits }]] = await t.pool.query(
      "SELECT COUNT(*) AS audits FROM audit_logs WHERE claim_id = ? AND action = 'CLAIM_APPROVED'", [claim.id]);
    assert.equal(Number(steps), 1);
    assert.equal(Number(audits), 1);
    process.stdout.write(`# 50-way approval race finished in ${elapsedMs} ms\n`);
  });

  test('20 parallel creates of different claims all succeed with unique ids and claim codes', async () => {
    const responses = await Promise.all(Array.from({ length: 20 }, () => submit(alice, t.claimPayload())));
    assert.deepEqual(tally(responses, (r) => r.status), { 201: 20 });
    const claims = responses.map((r) => r.body.data.claim);
    assert.equal(new Set(claims.map((c) => c.id)).size, 20);
    assert.equal(new Set(claims.map((c) => c.claimCode)).size, 20);
  });

  test('30 parallel creates from three employees never collide', async () => {
    const people = [alice, bob, carol];
    const responses = await Promise.all(Array.from({ length: 30 }, (_, i) => submit(people[i % 3], t.claimPayload())));
    assert.deepEqual(tally(responses, (r) => r.status), { 201: 30 });
  });

  test('10 parallel identical submits: exactly 1 accepted, 9 flagged as duplicates', async () => {
    const payload = t.claimPayload({ merchantName: `Race Cafe ${randomUUID().slice(0, 8)}`, amount: 180 });
    const responses = await Promise.all(Array.from({ length: 10 }, () => submit(bob, payload)));
    assert.deepEqual(tally(responses, (r) => r.status), { 201: 10 });
    const claims = responses.map((r) => r.body.data.claim);
    assert.deepEqual(tally(claims, (c) => c.status), { PENDING_MANAGER: 1, FLAGGED: 9 });
    assert.ok(claims.filter((c) => c.status === 'FLAGGED').every((c) => c.policyFlags.includes('POSSIBLE_DUPLICATE')));
  });

  test('two identical drafts submitted at the same time: one accepted, one flagged', async () => {
    const payload = t.claimPayload({ merchantName: `Draft Race ${randomUUID().slice(0, 8)}`, action: 'DRAFT' });
    const [d1, d2] = await Promise.all([submit(carol, payload), submit(carol, payload)]);
    const outcomes = await Promise.all([d1, d2].map((d) =>
      t.call('PATCH', `/claims/${d.body.data.claim.id}/submit`, { token: carol.token })));
    assert.deepEqual(outcomes.map((o) => o.status), [200, 200]);
    assert.deepEqual(tally(outcomes, (o) => o.body.data.claim.status), { PENDING_MANAGER: 1, FLAGGED: 1 });
  });
});
