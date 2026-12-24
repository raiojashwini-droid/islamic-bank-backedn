import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import { env } from '../config/env.js';

export function maskAccountNumber(rawAccount) {
  const compact = String(rawAccount || '').replace(/[\s-]+/g, '');
  if (!compact) return '••••';
  if (compact.length <= 4) {
    return `•••• ${compact}`;
  }
  return `•••• •••• ${compact.slice(-4)}`;
}

export function hashAccountNumber(rawAccount) {
  const compact = String(rawAccount || '').replace(/[\s-]+/g, '').toUpperCase();
  return crypto.createHmac('sha256', env.ACCOUNT_HMAC_SECRET).update(compact).digest('hex');
}

export function generateVerificationRef() {
  return `VRF-${crypto.randomBytes(10).toString('hex').toUpperCase()}`;
}

export function generateStatementRef() {
  const year = new Date().getUTCFullYear();
  const suffix = crypto.randomInt(10000, 100000);
  return `STMT-${year}-${suffix}`;
}

export function isLoopbackUrl(rawUrl) {
  try {
    const parsed = new URL(String(rawUrl || '').trim());
    const host = parsed.hostname.toLowerCase();
    return host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]';
  } catch {
    return true;
  }
}

export function isLocalOrPrivateUrl(rawUrl) {
  try {
    const parsed = new URL(String(rawUrl || '').trim());
    const host = parsed.hostname.toLowerCase();
    return (
      isLoopbackUrl(rawUrl) ||
      /^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host) ||
      /^192\.168\.\d{1,3}\.\d{1,3}$/.test(host) ||
      /^172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}$/.test(host)
    );
  } catch {
    return true;
  }
}

export function buildPublicVerificationUrl(referenceId) {
  return `${env.PUBLIC_APP_URL}/verify/${encodeURIComponent(referenceId)}`;
}

export function resolvePublicVerificationUrl(storedUrl, referenceId) {
  if (!referenceId) return storedUrl || '';
  if (!storedUrl) {
    return buildPublicVerificationUrl(referenceId);
  }
  if (!isLocalOrPrivateUrl(env.PUBLIC_APP_URL) && isLocalOrPrivateUrl(storedUrl)) {
    return buildPublicVerificationUrl(referenceId);
  }
  if (!isLoopbackUrl(env.PUBLIC_APP_URL) && isLoopbackUrl(storedUrl)) {
    return buildPublicVerificationUrl(referenceId);
  }
  return storedUrl;
}

export async function sha256File(filePath) {
  const hash = crypto.createHash('sha256');
  const data = await fs.readFile(filePath);
  hash.update(data);
  return hash.digest('hex');
}

export function sha256Buffer(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}
