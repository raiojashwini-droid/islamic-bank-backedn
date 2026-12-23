import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const BACKEND_ROOT = path.resolve(__dirname, '..', '..');

dotenv.config({ path: path.join(BACKEND_ROOT, '.env') });

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(5000),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  PUBLIC_APP_URL: z.string().url('PUBLIC_APP_URL must be a valid URL').transform((v) => v.replace(/\/$/, '')),
  CORS_ORIGIN: z.string().min(1).default('http://localhost:5174'),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  JWT_EXPIRES_IN: z.string().min(1).default('8h'),
  JWT_REMEMBER_EXPIRES_IN: z.string().min(1).default('7d'),
  ACCOUNT_HMAC_SECRET: z.string().min(32, 'ACCOUNT_HMAC_SECRET must be at least 32 characters'),
  MAX_PDF_SIZE_MB: z.coerce.number().min(1).max(50).default(15),
  DEMO_ADMIN_USERNAME: z.string().min(3).default('admin'),
  DEMO_ADMIN_EMAIL: z.string().email().default('admin@qrverify.com'),
  DEMO_ADMIN_NAME: z.string().min(2).default('Elena Vance'),
  DEMO_ADMIN_PASSWORD: z.string().optional(),
  ENABLE_DEMO_LOGIN: z
    .enum(['true', 'false'])
    .optional()
    .default('false')
    .transform((v) => v === 'true'),
  DEMO_CLIENT_USERNAME: z.string().min(3).default('demo_client'),
  DEMO_CLIENT_EMAIL: z.string().email().default('demo@qrverify.com'),
  DEMO_CLIENT_NAME: z.string().min(2).default('Demo Client Viewer'),
  DEMO_CLIENT_ROLE: z.string().min(2).default('Demo Verifier'),
  DEMO_CLIENT_PASSWORD: z.string().optional(),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid backend environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = {
  ...parsed.data,
  BACKEND_ROOT,
  STORAGE_DIR: path.join(BACKEND_ROOT, 'storage'),
  STATEMENTS_STORAGE_DIR: path.join(BACKEND_ROOT, 'storage', 'statements'),
  LOGOS_STORAGE_DIR: path.join(BACKEND_ROOT, 'storage', 'logos'),
  TMP_STORAGE_DIR: path.join(BACKEND_ROOT, 'storage', 'tmp'),
  MAX_PDF_BYTES: parsed.data.MAX_PDF_SIZE_MB * 1024 * 1024,
  CORS_ORIGINS: parsed.data.CORS_ORIGIN.split(',').map((s) => s.trim()).filter(Boolean),
};
