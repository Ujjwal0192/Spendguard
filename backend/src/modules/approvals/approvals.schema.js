import { z } from 'zod';

export const decisionBody = z.object({
  decision: z.enum(['APPROVE', 'REJECT', 'REIMBURSE']),
  remarks: z.string().trim().max(500).optional(),
}).strict();

export const queueQuery = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  cursor: z.coerce.number().int().positive().optional(),
}).strict();
