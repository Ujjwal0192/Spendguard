import { pool, withTransaction } from '../../config/db.js';
import { AppError } from '../../utils/appError.js';
import { formatClaimCode, parseClaimCode } from '../../utils/claimCode.js';
import { STATUS, canMove } from '../../utils/claimStateMachine.js';
import { toIso } from '../../utils/dates.js';
import { computeFingerprint, normalizeMerchant } from '../../utils/hash.js';
import { centsToDecimal, decimalToCents } from '../../utils/money.js';
import { auditTrail, writeAudit } from '../audit/audit.repository.js';
import { evaluatePolicy } from './policy.js';
import * as repo from './claims.repository.js';

export function toClaimDto(row) {
  return {
    id: row.id,
    claimCode: formatClaimCode(row.id),
    title: row.title,
    merchantName: row.merchant_name,
    category: row.category,
    amount: row.amount,
    expenseDate: row.expense_date,
    receiptUrl: row.receipt_url,
    policyFlags: row.policy_flags ?? [],
    status: row.status,
    submittedBy: row.submitted_by,
    ownerId: row.user_id,
    departmentId: row.department_id,
    submittedAt: toIso(row.submitted_at),
    createdAt: toIso(row.created_at),
  };
}

/** Runs the policy rules for one submission. Caller must already hold the fingerprint lock. */
async function assessSubmission(conn, { rule, userId, fingerprint, amountCents, receiptUrl, expenseDate, excludeId }) {
  const isDuplicate = await repo.findDuplicate(conn, {
    userId,
    fingerprint,
    expenseDate,
    windowDays: rule.duplicate_window_days,
    excludeId,
  });
  const flags = evaluatePolicy({
    amountCents,
    hasReceipt: Boolean(receiptUrl),
    capCents: decimalToCents(rule.max_amount),
    receiptThresholdCents: decimalToCents(rule.receipt_required_above),
    isDuplicate,
  });
  const status = flags.length ? STATUS.FLAGGED : STATUS.PENDING_MANAGER;
  if (!canMove(STATUS.DRAFT, status)) throw new AppError(500, 'INTERNAL_ERROR', 'Unreachable submission state.');
  return { flags, status };
}

export async function createClaim(user, input) {
  const merchantNormalized = normalizeMerchant(input.merchantName);
  const fingerprint = computeFingerprint(user.id, merchantNormalized, input.amountCents);
  const submitting = input.action === 'SUBMIT';

  const claimId = await withTransaction(async (conn) => {
    const rule = await repo.findRule(conn, input.category);
    let status = STATUS.DRAFT;
    let policyFlags = [];
    if (submitting) {
      await repo.lockFingerprint(conn, fingerprint);
      ({ flags: policyFlags, status } = await assessSubmission(conn, {
        rule,
        userId: user.id,
        fingerprint,
        amountCents: input.amountCents,
        receiptUrl: input.receiptUrl,
        expenseDate: input.expenseDate,
        excludeId: 0,
      }));
    }
    const id = await repo.insertClaim(conn, {
      userId: user.id,
      departmentId: user.departmentId,
      title: input.title,
      merchantName: input.merchantName,
      merchantNormalized,
      category: input.category,
      amount: centsToDecimal(input.amountCents),
      expenseDate: input.expenseDate,
      receiptUrl: input.receiptUrl ?? null,
      fingerprint,
      policyFlags,
      status,
      submittedAt: submitting ? new Date() : null,
    });
    await writeAudit(conn, { claimId: id, actorId: user.id, action: 'CLAIM_CREATED', toStatus: STATUS.DRAFT });
    if (submitting) {
      await writeAudit(conn, {
        claimId: id, actorId: user.id, action: 'CLAIM_SUBMITTED',
        fromStatus: STATUS.DRAFT, toStatus: status, detail: { policyFlags },
      });
    }
    return id;
  }, { isolation: 'READ COMMITTED' });

  return toClaimDto(await repo.findClaimDetail(pool, claimId));
}

export async function submitDraft(user, claimId) {
  await withTransaction(async (conn) => {
    const claim = await repo.findClaimForUpdate(conn, claimId);
    if (!claim) throw new AppError(404, 'CLAIM_NOT_FOUND', 'Claim not found.');
    if (claim.user_id !== user.id) throw new AppError(403, 'FORBIDDEN', 'Only the owner can submit this claim.');
    if (claim.status !== STATUS.DRAFT) {
      throw new AppError(409, 'STATE_CONFLICT', `Claim is ${claim.status}; only a DRAFT can be submitted.`);
    }
    await repo.lockFingerprint(conn, claim.fingerprint);
    const rule = await repo.findRule(conn, claim.category);
    const { flags, status } = await assessSubmission(conn, {
      rule,
      userId: user.id,
      fingerprint: claim.fingerprint,
      amountCents: decimalToCents(claim.amount),
      receiptUrl: claim.receipt_url,
      expenseDate: claim.expense_date,
      excludeId: claim.id,
    });
    await repo.markSubmitted(conn, { id: claim.id, status, policyFlags: flags });
    await writeAudit(conn, {
      claimId: claim.id, actorId: user.id, action: 'CLAIM_SUBMITTED',
      fromStatus: STATUS.DRAFT, toStatus: status, detail: { policyFlags: flags },
    });
  }, { isolation: 'READ COMMITTED' });

  return toClaimDto(await repo.findClaimDetail(pool, claimId));
}

function scopeFor(user) {
  if (user.role === 'EMPLOYEE') return { userId: user.id };
  if (user.role === 'MANAGER') return { departmentId: user.departmentId };
  return {};
}

export async function listClaims(user, query) {
  const { limit, cursor, q, ...filters } = query;
  if (q) {
    const claimId = parseClaimCode(q);
    if (claimId) filters.claimId = claimId;
    else filters.merchantPrefix = q.toLowerCase();
  }
  const rows = await repo.listClaims(pool, { scope: scopeFor(user), filters, cursor, limit });
  const page = rows.slice(0, limit);
  return { items: page.map(toClaimDto), nextCursor: rows.length > limit ? page[page.length - 1].id : null };
}

export async function getClaim(user, claimId) {
  const row = await repo.findClaimDetail(pool, claimId);
  const allowed = row && (
    user.role === 'FINANCE'
    || (user.role === 'MANAGER' && row.department_id === user.departmentId)
    || row.user_id === user.id
  );
  if (!allowed) throw new AppError(404, 'CLAIM_NOT_FOUND', 'Claim not found.');
  const trail = await auditTrail(pool, claimId);
  return {
    ...toClaimDto(row),
    history: trail.map((a) => ({
      action: a.action, from: a.from_status, to: a.to_status, actor: a.actor, detail: a.detail, at: toIso(a.created_at),
    })),
  };
}

export async function policyRules() {
  const rules = await repo.listRules(pool);
  return rules.map((r) => ({
    category: r.category,
    maxAmount: r.max_amount,
    receiptRequiredAbove: r.receipt_required_above,
    duplicateWindowDays: r.duplicate_window_days,
  }));
}
