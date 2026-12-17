import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { USERS, startTestServer } from './helpers.mjs';

describe('audit log is append-only at the database level', () => {
  let t;
  let claimId;
  before(async () => {
    t = await startTestServer();
    const alice = await t.login(USERS.alice);
    claimId = (await t.call('POST', '/claims', { token: alice.token, body: t.claimPayload() })).body.data.claim.id;
  });
  after(() => t.close());

  test('UPDATE on audit_logs is rejected by a trigger', async () => {
    await assert.rejects(
      t.pool.query("UPDATE audit_logs SET action = 'TAMPERED' WHERE claim_id = ?", [claimId]),
      /append-only/,
    );
  });

  test('DELETE on audit_logs is rejected by a trigger', async () => {
    await assert.rejects(t.pool.query('DELETE FROM audit_logs WHERE claim_id = ?', [claimId]), /append-only/);
  });

  test('rows written by the application are intact after the tamper attempts', async () => {
    const [rows] = await t.pool.query('SELECT action FROM audit_logs WHERE claim_id = ? ORDER BY id', [claimId]);
    assert.deepEqual(rows.map((r) => r.action), ['CLAIM_CREATED', 'CLAIM_SUBMITTED']);
  });
});
