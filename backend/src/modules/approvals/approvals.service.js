import { env } from '../../config/env.js';
import { pool, withTransaction } from '../../config/db.js';
import { AppError } from '../../utils/appError.js';
import { formatClaimCode } from '../../utils/claimCode.js';
import { STATUS, canMove } from '../../utils/claimStateMachine.js';
import { decimalToCents } from '../../utils/money.js';
import { writeAudit } from '../audit/audit.repository.js';
import * as claimsRepo from '../claims/claims.repository.js';
import { toClaimDto } from '../claims/claims.service.js';
import * as repo from './approvals.repository.js';

const MANAGER_QUEUE = [STATUS.PENDING_MANAGER, STATUS.FLAGGED];
const FINANCE_QUEUE = [STATUS.PENDING_FINANCE, STATUS.APPROVED];

const stateConflict = (claim, role) =>
  new AppError(409, 'STATE_CONFLICT', `Claim is ${claim.status}; a ${role} cannot act on it in that state.`);

function resolveTarget(role, claim, decision) {
  if (role === 'MANAGER') {
    if (decision === 'REIMBURSE') throw new AppError(403, 'FORBIDDEN_ROLE_ACTION', 'Managers cannot reimburse.');
    if (!MANAGER_QUEUE.includes(claim.status)) throw stateConflict(claim, role);
    if (decision === 'REJECT') return STATUS.REJECTED;
    return decimalToCents(claim.amount) > env.managerLimitCents ? STATUS.PENDING_FINANCE : STATUS.APPROVED;
  }
  if (decision === 'REIMBURSE') {
    if (claim.status !== STATUS.APPROVED) throw stateConflict(claim, role);
    return STATUS.REIMBURSED;
  }
  if (claim.status !== STATUS.PENDING_FINANCE) throw stateConflict(claim, role);
  return decision === 'APPROVE' ? STATUS.APPROVED : STATUS.REJECTED;
}

function auditActionFor(decision, toStatus) {
  if (decision === 'REJECT') return 'CLAIM_REJECTED';
  if (decision === 'REIMBURSE') return 'CLAIM_REIMBURSED';
  return toStatus === STATUS.PENDING_FINANCE ? 'CLAIM_ESCALATED' : 'CLAIM_APPROVED';
}

export async function decideClaim(actor, claimId, { decision, remarks }) {
  return withTransaction(async (conn) => {
    // The row lock is the whole concurrency story: later deciders wait here, then see the new status.
    const claim = await claimsRepo.findClaimForUpdate(conn, claimId);
    if (!claim) throw new AppError(404, 'CLAIM_NOT_FOUND', 'Claim not found.');
    if (claim.user_id === actor.id) {
      throw new AppError(403, 'SELF_APPROVAL_FORBIDDEN', 'You cannot decide your own claim.');
    }
    if (actor.role === 'MANAGER' && claim.department_id !== actor.departmentId) {
      throw new AppError(403, 'FORBIDDEN_DEPARTMENT', 'This claim belongs to another department.');
    }
    const target = resolveTarget(actor.role, claim, decision);
    if (!canMove(claim.status, target)) throw stateConflict(claim, actor.role);

    await repo.updateStatus(conn, claim.id, target);
    await repo.insertStep(conn, {
      claimId: claim.id, actorId: actor.id, decision, fromStatus: claim.status, toStatus: target, remarks,
    });
    await writeAudit(conn, {
      claimId: claim.id,
      actorId: actor.id,
      action: auditActionFor(decision, target),
      fromStatus: claim.status,
      toStatus: target,
      detail: remarks ? { remarks } : null,
    });
    return { id: claim.id, claimCode: formatClaimCode(claim.id), previousStatus: claim.status, status: target };
  });
}

export async function approvalQueue(actor, { limit, cursor }) {
  const isManager = actor.role === 'MANAGER';
  const rows = await repo.listQueue(pool, {
    statuses: isManager ? MANAGER_QUEUE : FINANCE_QUEUE,
    departmentId: isManager ? actor.departmentId : null,
    cursor,
    limit,
  });
  const page = rows.slice(0, limit);
  return { items: page.map(toClaimDto), nextCursor: rows.length > limit ? page[page.length - 1].id : null };
}
