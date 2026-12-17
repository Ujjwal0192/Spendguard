import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canMove } from '../src/utils/claimStateMachine.js';
import { formatClaimCode, parseClaimCode } from '../src/utils/claimCode.js';
import { csvCell } from '../src/utils/csv.js';
import { computeFingerprint, normalizeMerchant } from '../src/utils/hash.js';
import { centsToDecimal, decimalToCents } from '../src/utils/money.js';
import { FLAG, evaluatePolicy } from '../src/modules/claims/policy.js';

const rule = { capCents: 80_000, receiptThresholdCents: 30_000 };
const check = (amountCents, hasReceipt = false, isDuplicate = false) =>
  evaluatePolicy({ amountCents, hasReceipt, isDuplicate, ...rule });

test('policy: a claim exactly at the cap and exactly at the receipt threshold passes', () => {
  assert.deepEqual(check(80_000, true), []);
  assert.deepEqual(check(30_000, false), []);
});

test('policy: one cent over each limit raises the matching flag', () => {
  assert.deepEqual(check(80_001, true), [FLAG.OVER_CATEGORY_LIMIT]);
  assert.deepEqual(check(30_001, false), [FLAG.MISSING_RECEIPT]);
  assert.deepEqual(check(30_001, true), []);
});

test('policy: flags combine and duplicates are reported', () => {
  assert.deepEqual(check(90_000, false), [FLAG.OVER_CATEGORY_LIMIT, FLAG.MISSING_RECEIPT]);
  assert.deepEqual(check(10_000, false, true), [FLAG.POSSIBLE_DUPLICATE]);
});

test('state machine: only the documented moves are allowed', () => {
  assert.equal(canMove('DRAFT', 'PENDING_MANAGER'), true);
  assert.equal(canMove('DRAFT', 'APPROVED'), false);
  assert.equal(canMove('PENDING_MANAGER', 'PENDING_FINANCE'), true);
  assert.equal(canMove('APPROVED', 'REIMBURSED'), true);
  assert.equal(canMove('PENDING_FINANCE', 'REIMBURSED'), false);
  for (const terminal of ['REIMBURSED', 'REJECTED']) {
    for (const target of ['APPROVED', 'REJECTED', 'DRAFT', 'PENDING_MANAGER']) {
      assert.equal(canMove(terminal, target), false, `${terminal} -> ${target}`);
    }
  }
});

test('csv: formula leaders are neutralised and special characters are quoted', () => {
  assert.equal(csvCell('=SUM(A1)'), "'=SUM(A1)");
  assert.equal(csvCell('+1'), "'+1");
  assert.equal(csvCell('-2'), "'-2");
  assert.equal(csvCell('@cmd'), "'@cmd");
  assert.equal(csvCell('a,b'), '"a,b"');
  assert.equal(csvCell('say "hi"'), '"say ""hi"""');
  assert.equal(csvCell('plain'), 'plain');
  assert.equal(csvCell(null), '');
});

test('claim code is derived from the id and round-trips', () => {
  assert.equal(formatClaimCode(42), 'EXP-000042');
  assert.equal(parseClaimCode('exp-000042'), 42);
  assert.equal(parseClaimCode('not a code'), null);
});

test('fingerprint ignores case and spacing in the merchant name but not the amount or user', () => {
  const a = computeFingerprint(1, normalizeMerchant('  Blue   Tokai '), 25_000);
  assert.equal(a, computeFingerprint(1, normalizeMerchant('blue tokai'), 25_000));
  assert.notEqual(a, computeFingerprint(1, 'blue tokai', 25_001));
  assert.notEqual(a, computeFingerprint(2, 'blue tokai', 25_000));
});

test('money helpers avoid float drift', () => {
  assert.equal(decimalToCents('1450.00'), 145_000);
  assert.equal(decimalToCents('0.10'), 10);
  assert.equal(centsToDecimal(145_005), '1450.05');
  assert.equal(centsToDecimal(7), '0.07');
});
