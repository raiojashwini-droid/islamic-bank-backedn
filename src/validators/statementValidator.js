import { z } from 'zod';

const isoDateRegex = /^\d{4}-\d{2}-\d{2}$/;

const numericBalanceSchema = z
  .union([z.number(), z.string()])
  .transform((val) => String(val ?? '').replace(/,/g, '').trim())
  .refine((val) => val.length > 0 && Number.isFinite(Number(val)) && Number(val) >= 0, {
    message: 'Must be a valid non-negative numeric value.',
  })
  .transform((val) => Number(val));

export const ALLOWED_CURRENCIES = ['BDT', 'USD', 'EUR', 'GBP', 'INR'];
export const ALLOWED_STATUSES = ['Verified', 'Pending', 'Expired', 'Revoked', 'Invalid'];
export const ALLOWED_ACCOUNT_TYPES = [
  'Mudaraba Savings',
  'Savings',
  'Current',
  'SMSA Regular',
  'Corporate Current',
  'Mudaraba Term Deposit',
];

const statementBaseObject = z.object({
  statementRefId: z
    .string()
    .trim()
    .min(3, 'Statement Reference must be at least 3 characters.')
    .max(64)
    .regex(/^[A-Za-z0-9/_-]+$/, 'Use only letters, numbers, hyphens, underscores, or slashes.')
    .optional(),
  accountNumber: z
    .string()
    .transform((v) => String(v ?? '').replace(/[\s-]+/g, ''))
    .refine((v) => v.length >= 6 && v.length <= 34 && /^[A-Za-z0-9]+$/.test(v), {
      message: 'Account Number must be 6–34 alphanumeric characters.',
    }),
  customerName: z.string().trim().min(2, 'Account Name is required.').max(140),
  openingBalance: numericBalanceSchema,
  closingBalance: numericBalanceSchema,
  generationDate: z.string().regex(isoDateRegex, 'Generation Date must be YYYY-MM-DD.'),
  statementPeriodStart: z.string().regex(isoDateRegex, 'Statement Period Start must be YYYY-MM-DD.'),
  statementPeriodEnd: z.string().regex(isoDateRegex, 'Statement Period End must be YYYY-MM-DD.'),
  currency: z
    .string()
    .trim()
    .toUpperCase()
    .refine((v) => ALLOWED_CURRENCIES.includes(v), { message: 'Unsupported currency code.' })
    .default('BDT'),
  expiryDate: z.string().regex(isoDateRegex, 'Valid Until date must be YYYY-MM-DD.'),
  status: z.enum(['Verified', 'Pending', 'Expired', 'Revoked', 'Invalid']).default('Verified'),

  // Section B Customer & Account Info
  customerId: z.string().trim().min(2, 'Customer ID is required.').max(64),
  fatherName: z.string().trim().min(2, 'Father Name is required.').max(120),
  motherName: z.string().trim().min(2, 'Mother Name is required.').max(120),
  spouse: z.string().trim().max(120).optional().nullable(),
  mobile: z
    .string()
    .trim()
    .min(6, 'Mobile Number must have at least 6 characters.')
    .max(40, 'Mobile Number must not exceed 40 characters.')
    .regex(/^[+\d][\d\s\-()]*$/, 'Mobile Number may contain only digits and phone characters (+, -, spaces).')
    .refine((v) => (v.match(/\d/g) || []).length >= 6, {
      message: 'Mobile Number must contain at least 6 digits.',
    }),
  address: z.string().trim().min(3, 'Address is required.').max(255),
  openingDate: z.string().regex(isoDateRegex, 'Opening Date must be YYYY-MM-DD.'),
  lastTransaction: z.string().regex(isoDateRegex, 'Last Transaction Date must be YYYY-MM-DD.'),
  accountType: z.string().trim().min(2, 'Account Type is required.').max(80),

  // Optional document password instruction
  isPasswordProtected: z
    .union([z.boolean(), z.string()])
    .optional()
    .transform((v) => v === true || v === 'true'),
  passwordInstruction: z.string().trim().max(255).optional().nullable(),
});

export const createStatementSchema = statementBaseObject
  .refine((d) => d.statementPeriodEnd >= d.statementPeriodStart, {
    path: ['statementPeriodEnd'],
    message: 'Statement Period End date cannot precede Start date.',
  })
  .refine((d) => d.expiryDate >= d.generationDate, {
    path: ['expiryDate'],
    message: 'Valid Until cannot precede Statement Generation Date.',
  })
  .refine((d) => d.lastTransaction >= d.openingDate, {
    path: ['lastTransaction'],
    message: 'Last Transaction Date cannot precede Opening Date.',
  });

export const updateStatementSchema = statementBaseObject.partial();

export const listStatementsQuerySchema = z.object({
  search: z.string().trim().max(100).optional().default(''),
  status: z.enum(['All', 'Verified', 'Pending', 'Expired', 'Revoked', 'Invalid']).optional().default('All'),
  dateFrom: z.string().regex(isoDateRegex).optional().or(z.literal('')).default(''),
  dateTo: z.string().regex(isoDateRegex).optional().or(z.literal('')).default(''),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(50).optional().default(8),
});
