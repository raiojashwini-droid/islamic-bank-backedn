import { z } from 'zod';

export const generateQrSchema = z.object({
  statementId: z.coerce.number().int().positive().optional(),
  statementRefId: z.string().trim().min(3).max(64).optional(),
  expiresAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  status: z.enum(['Verified', 'Pending', 'Expired', 'Revoked', 'Invalid']).optional(),
}).refine((d) => Boolean(d.statementId || d.statementRefId), {
  message: 'Either statementId or statementRefId is required.',
});

export const listQrQuerySchema = z.object({
  search: z.string().trim().max(100).optional().default(''),
  status: z.enum(['All', 'Verified', 'Pending', 'Expired', 'Revoked', 'Invalid']).optional().default('All'),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(50).optional().default(10),
});
