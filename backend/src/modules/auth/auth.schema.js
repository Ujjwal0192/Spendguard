import { z } from 'zod';

export const loginBody = z.object({
  email: z.email().max(190).transform((v) => v.toLowerCase()),
  password: z.string().min(1).max(200),
}).strict();
