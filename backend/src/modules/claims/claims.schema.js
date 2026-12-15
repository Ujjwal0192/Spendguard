import { z } from 'zod';

export const CATEGORIES = ['MEALS', 'TRAVEL', 'SOFTWARE', 'EQUIPMENT', 'OTHER'];
export const STATUSES = ['DRAFT', 'PENDING_MANAGER', 'FLAGGED', 'PENDING_FINANCE', 'APPROVED', 'REIMBURSED', 'REJECTED'];

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((v) => {
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(v);
}, 'must be a real calendar date');

// Accepts 12.5, "12.50"; returns integer cents so the rest of the code never touches floats.
const amountToCents = z.union([z.number(), z.string()]).transform((value, ctx) => {
  const n = typeof value === 'number' ? value : Number(value);
  const valid = Number.isFinite(n) && n > 0 && n <= 1_000_000 && Math.abs(n * 100 - Math.round(n * 100)) < 1e-6;
  if (!valid) {
    ctx.addIssue({ code: 'custom', message: 'amount must be above 0, at most 1,000,000, with at most 2 decimals' });
    return z.NEVER;
  }
  return Math.round(n * 100);
});

const httpUrl = z.string().max(500).refine((v) => {
  try {
    return ['http:', 'https:'].includes(new URL(v).protocol);
  } catch {
    return false;
  }
}, 'receiptUrl must be an http(s) URL');

export const createClaimBody = z.object({
  title: z.string().trim().min(1).max(160),
  merchantName: z.string().trim().min(1).max(160),
  category: z.enum(CATEGORIES),
  amount: amountToCents,
  expenseDate: isoDate.refine((v) => v <= new Date().toISOString().slice(0, 10), 'expenseDate cannot be in the future'),
  receiptUrl: httpUrl.nullish(),
  action: z.enum(['DRAFT', 'SUBMIT']).default('DRAFT'),
}).strict();

export const listClaimsQuery = z.object({
  status: z.enum(STATUSES).optional(),
  category: z.enum(CATEGORIES).optional(),
  q: z.string().trim().min(1).max(60).optional(),
  from: isoDate.optional(),
  to: isoDate.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  cursor: z.coerce.number().int().positive().optional(),
}).strict();

export const idParam = z.object({ id: z.coerce.number().int().positive() });
