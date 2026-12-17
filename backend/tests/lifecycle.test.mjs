import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { randomUUID } from 'node:crypto';
import { USERS, daysAgo, startTestServer, today } from './helpers.mjs';

describe('claim lifecycle, RBAC, policy and listing (real MySQL)', () => {
  let t;
  let alice; let bob; let managerEng; let managerSales; let finance;

  before(async () => {
    t = await startTestServer();
    [alice, bob, managerEng, managerSales, finance] = await Promise.all(
      [USERS.alice, USERS.bob, USERS.managerEng, USERS.managerSales, USERS.finance].map(t.login),
    );
  });
  after(() => t.close());

  const create = async (who, overrides = {}) => {
    const res = await t.call('POST', '/claims', { token: who.token, body: t.claimPayload(overrides) });
    assert.equal(res.status, 201, res.text);
    return res.body.data.claim;
  };
  const decide = (who, id, decision, remarks) =>
    t.call('PATCH', `/approvals/${id}/decision`, { token: who.token, body: { decision, remarks } });

  test('claim under the manager limit: submit, approve, reimburse, with a full audit trail', async () => {
    const claim = await create(alice);
    assert.equal(claim.status, 'PENDING_MANAGER');
    assert.deepEqual(claim.policyFlags, []);

    const approved = await decide(managerEng, claim.id, 'APPROVE', 'ok');
    assert.equal(approved.status, 200);
    assert.equal(approved.body.data.claim.status, 'APPROVED');
    const paid = await decide(finance, claim.id, 'REIMBURSE');
    assert.equal(paid.body.data.claim.status, 'REIMBURSED');

    const detail = await t.call('GET', `/claims/${claim.id}`, { token: alice.token });
    assert.deepEqual(detail.body.data.claim.history.map((h) => h.action),
      ['CLAIM_CREATED', 'CLAIM_SUBMITTED', 'CLAIM_APPROVED', 'CLAIM_REIMBURSED']);
  });

  test('claim above the manager limit escalates to finance', async () => {
    const claim = await create(alice, {
      category: 'EQUIPMENT', amount: 12_000, receiptUrl: 'https://example.com/receipt.pdf',
    });
    assert.equal(claim.status, 'PENDING_MANAGER');
    const escalated = await decide(managerEng, claim.id, 'APPROVE');
    assert.equal(escalated.body.data.claim.status, 'PENDING_FINANCE');
    assert.equal((await decide(managerEng, claim.id, 'APPROVE')).status, 409);
    assert.equal((await decide(finance, claim.id, 'APPROVE')).body.data.claim.status, 'APPROVED');
    assert.equal((await decide(finance, claim.id, 'REIMBURSE')).body.data.claim.status, 'REIMBURSED');
  });

  test('draft is created without policy evaluation and can be submitted exactly once', async () => {
    const draft = await create(alice, { action: 'DRAFT' });
    assert.equal(draft.status, 'DRAFT');
    assert.equal(draft.submittedAt, null);
    const submitted = await t.call('PATCH', `/claims/${draft.id}/submit`, { token: alice.token });
    assert.equal(submitted.status, 200);
    assert.equal(submitted.body.data.claim.status, 'PENDING_MANAGER');
    assert.equal((await t.call('PATCH', `/claims/${draft.id}/submit`, { token: alice.token })).status, 409);
    assert.equal((await t.call('PATCH', `/claims/${draft.id}/submit`, { token: bob.token })).status, 403);
  });

  test('invalid transitions and wrong-role actions are rejected', async () => {
    const claim = await create(alice);
    assert.equal((await decide(finance, claim.id, 'REIMBURSE')).status, 409);
    assert.equal((await decide(finance, claim.id, 'APPROVE')).status, 409);
    assert.equal((await decide(managerEng, claim.id, 'REIMBURSE')).status, 403);
    assert.equal((await decide(alice, claim.id, 'APPROVE')).status, 403);

    const rejected = await decide(managerEng, claim.id, 'REJECT', 'no receipt');
    assert.equal(rejected.body.data.claim.status, 'REJECTED');
    assert.equal((await decide(managerEng, claim.id, 'APPROVE')).status, 409);
  });

  test('RBAC: queue and reports are closed to employees, scoped to department for managers', async () => {
    assert.equal((await t.call('GET', '/approvals/queue', { token: alice.token })).status, 403);
    assert.equal((await t.call('GET', '/reports/summary', { token: alice.token })).status, 403);

    const engClaim = await create(alice);
    assert.equal((await decide(managerSales, engClaim.id, 'APPROVE')).body.error.code, 'FORBIDDEN_DEPARTMENT');

    const queue = await t.call('GET', '/approvals/queue?limit=100', { token: managerSales.token });
    assert.ok(queue.body.data.items.every((c) => c.departmentId === managerSales.user.departmentId));
  });

  test('self-approval is blocked even for a manager', async () => {
    const own = await create(managerEng);
    const res = await decide(managerEng, own.id, 'APPROVE');
    assert.equal(res.status, 403);
    assert.equal(res.body.error.code, 'SELF_APPROVAL_FORBIDDEN');
  });

  test('an employee cannot read another employee\'s claim', async () => {
    const claim = await create(alice);
    assert.equal((await t.call('GET', `/claims/${claim.id}`, { token: bob.token })).status, 404);
    assert.equal((await t.call('GET', `/claims/${claim.id}`, { token: managerEng.token })).status, 200);
  });

  test('policy boundaries over the API: cap and receipt threshold are strict greater-than', async () => {
    const atCap = await create(alice, { amount: '800.00', receiptUrl: 'https://example.com/r.pdf' });
    assert.deepEqual(atCap.policyFlags, []);
    assert.equal(atCap.status, 'PENDING_MANAGER');

    const overCap = await create(alice, { amount: '800.01', receiptUrl: 'https://example.com/r.pdf' });
    assert.deepEqual(overCap.policyFlags, ['OVER_CATEGORY_LIMIT']);
    assert.equal(overCap.status, 'FLAGGED');

    assert.deepEqual((await create(alice, { amount: '300.00' })).policyFlags, []);
    assert.deepEqual((await create(alice, { amount: '300.01' })).policyFlags, ['MISSING_RECEIPT']);
    assert.deepEqual((await create(alice, { amount: '300.01', receiptUrl: 'https://example.com/r.pdf' })).policyFlags, []);
  });

  test('a flagged claim still reaches the manager and can be approved', async () => {
    const flagged = await create(alice, { amount: '900.00' });
    assert.equal(flagged.status, 'FLAGGED');
    const queue = await t.call('GET', '/approvals/queue?limit=100', { token: managerEng.token });
    assert.ok(queue.body.data.items.some((c) => c.id === flagged.id));
    assert.equal((await decide(managerEng, flagged.id, 'APPROVE')).body.data.claim.status, 'APPROVED');
  });

  test('duplicate detection: same merchant, amount and user within the window is flagged; outside it is not', async () => {
    const merchant = `Dup Cafe ${randomUUID().slice(0, 6)}`;
    const first = await create(alice, { merchantName: merchant, amount: 410, receiptUrl: 'https://example.com/r.pdf', expenseDate: daysAgo(10) });
    assert.equal(first.status, 'PENDING_MANAGER');
    const outsideWindow = await create(alice, { merchantName: merchant, amount: 410, receiptUrl: 'https://example.com/r.pdf', expenseDate: today() });
    assert.deepEqual(outsideWindow.policyFlags, [], 'MEALS window is 7 days; 10 days apart is not a duplicate');

    const insideWindow = await create(alice, { merchantName: `  ${merchant.toUpperCase()}  `, amount: '410.00', receiptUrl: 'https://example.com/r.pdf', expenseDate: daysAgo(2) });
    assert.deepEqual(insideWindow.policyFlags, ['POSSIBLE_DUPLICATE']);
    assert.equal(insideWindow.status, 'FLAGGED');

    const otherUser = await create(bob, { merchantName: merchant, amount: 410, receiptUrl: 'https://example.com/r.pdf' });
    assert.deepEqual(otherUser.policyFlags, [], 'a different employee is never a duplicate');
  });

  test('input validation: bad amounts, unknown keys, unsafe URLs and future dates return 400', async () => {
    const bad = async (overrides) => {
      const res = await t.call('POST', '/claims', { token: alice.token, body: t.claimPayload(overrides) });
      assert.equal(res.status, 400, JSON.stringify(overrides));
      assert.equal(res.body.error.code, 'VALIDATION_ERROR');
      assert.ok(res.body.error.requestId);
    };
    await bad({ amount: -5 });
    await bad({ amount: 0 });
    await bad({ amount: 1.234 });
    await bad({ category: 'YACHTS' });
    await bad({ receiptUrl: 'javascript:alert(1)' });
    await bad({ expenseDate: '2999-01-01' });
    await bad({ expenseDate: '2026-02-31' });
    await bad({ surprise: true });
  });

  test('keyset pagination walks all rows once, newest first, with no overlap', async () => {
    const prefix = `pager${randomUUID().slice(0, 6)}`;
    const ids = [];
    for (let i = 0; i < 5; i += 1) ids.push((await create(alice, { merchantName: `${prefix} ${i}`, amount: 100 + i })).id);

    const seen = [];
    let cursor = null;
    let pages = 0;
    do {
      const qs = `q=${prefix}&limit=2${cursor ? `&cursor=${cursor}` : ''}`;
      const page = await t.call('GET', `/claims?${qs}`, { token: alice.token });
      assert.equal(page.status, 200);
      seen.push(...page.body.data.items.map((c) => c.id));
      cursor = page.body.data.nextCursor;
      pages += 1;
    } while (cursor);

    assert.equal(pages, 3);
    assert.deepEqual(seen, [...ids].sort((a, b) => b - a));
  });

  test('search by claim code finds exactly that claim', async () => {
    const claim = await create(alice);
    const res = await t.call('GET', `/claims?q=${claim.claimCode}`, { token: alice.token });
    assert.deepEqual(res.body.data.items.map((c) => c.id), [claim.id]);
  });

  test('CSV export neutralises spreadsheet formulas', async () => {
    const claim = await create(alice, { merchantName: '=HYPERLINK("http://evil.test","click")' });
    const res = await t.call('GET', '/reports/export.csv', { token: finance.token });
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /text\/csv/);
    assert.ok(res.text.includes(claim.claimCode));
    assert.ok(res.text.includes(`"'=HYPERLINK(""http://evil.test"",""click"")"`));
    assert.ok(!res.text.split('\r\n').some((line) => /(^|,)=HYPERLINK/.test(line)));
  });

  test('spend summary returns totals by status and approved spend by category', async () => {
    const res = await t.call('GET', '/reports/summary', { token: finance.token });
    assert.equal(res.status, 200);
    assert.ok(Array.isArray(res.body.data.byStatus));
    assert.ok(res.body.data.byStatus.every((r) => typeof r.claims === 'number'));
    assert.ok(Array.isArray(res.body.data.approvedSpendByCategory));
  });
});
