import { z } from 'zod';

export const updateSettingsSchema = z.object({
  // System theme & portal settings (matches SettingsPage.jsx)
  displayName: z.string().trim().min(2).max(120).optional(),
  subtitle: z.string().trim().max(180).optional(),
  primaryColor: z
    .string()
    .trim()
    .regex(/^#[0-9A-Fa-f]{6}$/, 'Primary color must be a 6-digit hex code.')
    .optional(),
  defaultExpiryDays: z.coerce.number().int().min(1).max(3650).optional(),
  autoExpireEnabled: z.boolean().optional(),

  // Admin profile fields (matches SettingsPage.jsx)
  fullName: z.string().trim().min(2).max(120).optional(),
  email: z.string().trim().email().max(120).optional(),
  username: z
    .string()
    .trim()
    .min(3)
    .max(60)
    .regex(/^[A-Za-z0-9._-]+$/)
    .optional(),
  role: z.string().trim().max(80).optional(),
  department: z.string().trim().max(100).optional(),
  phone: z.string().trim().max(40).optional(),
  bio: z.string().trim().max(500).optional(),
});
