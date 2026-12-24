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

const PRODUCTION_PUBLIC_APP_URL = 'https://islamic-bank1.netlify.app';

function isLocalOrPrivateHostUrl(rawUrl) {
  try {
    const parsedUrl = new URL(String(rawUrl || '').trim());
    const host = parsedUrl.hostname.toLowerCase();
    return (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '[::1]' ||
      /^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host) ||
      /^192\.168\.\d{1,3}\.\d{1,3}$/.test(host) ||
      /^172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}$/.test(host)
    );
  } catch {
    return true;
  }
}

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid backend environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

const isHostedRuntime =
  parsed.data.NODE_ENV === 'production' ||
  Boolean(
    process.env.RAILWAY_ENVIRONMENT ||
      process.env.RAILWAY_ENVIRONMENT_NAME ||
      process.env.RAILWAY_PROJECT_ID ||
      process.env.RAILWAY_SERVICE_ID ||
      process.env.RAILWAY_PUBLIC_DOMAIN
  );

const resolvedPublicAppUrl =
  isHostedRuntime && isLocalOrPrivateHostUrl(parsed.data.PUBLIC_APP_URL)
    ? PRODUCTION_PUBLIC_APP_URL
    : parsed.data.PUBLIC_APP_URL;

export const env = {
  ...parsed.data,
  PUBLIC_APP_URL: resolvedPublicAppUrl,
  BACKEND_ROOT,
  STORAGE_DIR: path.join(BACKEND_ROOT, 'storage'),
  STATEMENTS_STORAGE_DIR: path.join(BACKEND_ROOT, 'storage', 'statements'),
  LOGOS_STORAGE_DIR: path.join(BACKEND_ROOT, 'storage', 'logos'),
  TMP_STORAGE_DIR: path.join(BACKEND_ROOT, 'storage', 'tmp'),
  MAX_PDF_BYTES: parsed.data.MAX_PDF_SIZE_MB * 1024 * 1024,
};
