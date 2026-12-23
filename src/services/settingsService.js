import path from 'node:path';
import { env } from '../config/env.js';
import { prisma } from '../config/prisma.js';
import { ApiError } from '../utils/apiError.js';
import { removeFileSafe } from '../utils/pdfUtils.js';
import { sanitizeAdmin } from './authService.js';

function formatSettings(row) {
  return {
    displayName: row.displayName,
    subtitle: row.subtitle,
    logoUrl: row.logoPath ? `/api/public/logo/${row.logoPath}` : '',
    primaryColor: row.primaryColor,
    defaultExpiryDays: row.defaultExpiryDays,
    autoExpireEnabled: row.autoExpireEnabled,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function getSettingsBundle(adminId) {
  const [admin, sys] = await Promise.all([
    prisma.admin.findUnique({ where: { id: adminId } }),
    prisma.systemSettings.upsert({
      where: { id: 1 },
      update: {},
      create: { id: 1 },
    }),
  ]);

  return {
    admin: sanitizeAdmin(admin),
    systemSettings: formatSettings(sys),
  };
}

export async function updateSettingsBundle(adminId, payload) {
  const hasProfileFields =
    payload.fullName !== undefined ||
    payload.email !== undefined ||
    payload.username !== undefined ||
    payload.role !== undefined ||
    payload.department !== undefined ||
    payload.phone !== undefined ||
    payload.bio !== undefined;

  const hasSystemFields =
    payload.displayName !== undefined ||
    payload.subtitle !== undefined ||
    payload.primaryColor !== undefined ||
    payload.defaultExpiryDays !== undefined ||
    payload.autoExpireEnabled !== undefined;

  if (!hasProfileFields && !hasSystemFields) {
    throw new ApiError(400, 'No valid settings fields were provided.');
  }

  if (payload.email || payload.username) {
    const conflict = await prisma.admin.findFirst({
      where: {
        id: { not: adminId },
        OR: [
          ...(payload.email ? [{ email: payload.email.toLowerCase() }] : []),
          ...(payload.username ? [{ username: payload.username }] : []),
        ],
      },
    });
    if (conflict) {
      throw new ApiError(409, 'Another administrator already uses that email or username.');
    }
  }

  const result = await prisma.$transaction(async (tx) => {
    const admin = hasProfileFields
      ? await tx.admin.update({
          where: { id: adminId },
          data: {
            ...(payload.fullName !== undefined ? { fullName: payload.fullName } : {}),
            ...(payload.email !== undefined ? { email: payload.email.toLowerCase() } : {}),
            ...(payload.username !== undefined ? { username: payload.username } : {}),
            ...(payload.role !== undefined ? { role: payload.role } : {}),
            ...(payload.department !== undefined ? { department: payload.department } : {}),
            ...(payload.phone !== undefined ? { phone: payload.phone } : {}),
            ...(payload.bio !== undefined ? { bio: payload.bio } : {}),
          },
        })
      : await tx.admin.findUnique({ where: { id: adminId } });

    const sys = hasSystemFields
      ? await tx.systemSettings.upsert({
          where: { id: 1 },
          update: {
            ...(payload.displayName !== undefined ? { displayName: payload.displayName } : {}),
            ...(payload.subtitle !== undefined ? { subtitle: payload.subtitle } : {}),
            ...(payload.primaryColor !== undefined ? { primaryColor: payload.primaryColor } : {}),
            ...(payload.defaultExpiryDays !== undefined ? { defaultExpiryDays: payload.defaultExpiryDays } : {}),
            ...(payload.autoExpireEnabled !== undefined ? { autoExpireEnabled: payload.autoExpireEnabled } : {}),
          },
          create: {
            id: 1,
            displayName: payload.displayName || 'Islami Bank Bangladesh PLC',
            subtitle: payload.subtitle || 'Bank Statement QR Verification Portal',
            primaryColor: payload.primaryColor || '#14532d',
            defaultExpiryDays: payload.defaultExpiryDays || 90,
            autoExpireEnabled: payload.autoExpireEnabled ?? true,
          },
        })
      : await tx.systemSettings.upsert({ where: { id: 1 }, update: {}, create: { id: 1 } });

    await tx.verificationLog.create({
      data: {
        adminId,
        actionType: 'SETTINGS_UPDATED',
        actorName: admin.fullName,
        description: 'Updated portal system or administrator settings.',
        outcome: 'SUCCESS',
      },
    });

    return { admin: sanitizeAdmin(admin), systemSettings: formatSettings(sys) };
  });

  return {
    message: 'Settings updated successfully.',
    ...result,
  };
}

export async function updateLogoSetting(admin, file) {
  if (!file) {
    throw new ApiError(400, 'Please select a valid PNG, JPG, or WEBP logo.');
  }

  const current = await prisma.systemSettings.upsert({ where: { id: 1 }, update: {}, create: { id: 1 } });
  const updated = await prisma.systemSettings.update({
    where: { id: 1 },
    data: { logoPath: file.filename },
  });

  if (current.logoPath) {
    await removeFileSafe(path.join(env.LOGOS_STORAGE_DIR, path.basename(current.logoPath)));
  }

  await prisma.verificationLog.create({
    data: {
      adminId: admin.id,
      actionType: 'LOGO_UPDATED',
      actorName: admin.fullName,
      description: 'Updated custom institution logo.',
      outcome: 'SUCCESS',
    },
  });

  return { message: 'Logo uploaded successfully.', systemSettings: formatSettings(updated) };
}

export async function resetLogoSetting(admin) {
  const current = await prisma.systemSettings.upsert({ where: { id: 1 }, update: {}, create: { id: 1 } });
  const updated = await prisma.systemSettings.update({
    where: { id: 1 },
    data: { logoPath: '' },
  });

  if (current.logoPath) {
    await removeFileSafe(path.join(env.LOGOS_STORAGE_DIR, path.basename(current.logoPath)));
  }

  await prisma.verificationLog.create({
    data: {
      adminId: admin.id,
      actionType: 'LOGO_UPDATED',
      actorName: admin.fullName,
      description: 'Reset logo to default branding.',
      outcome: 'SUCCESS',
    },
  });

  return { message: 'Logo reset to default.', systemSettings: formatSettings(updated) };
}
