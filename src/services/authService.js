import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { prisma } from '../config/prisma.js';
import { ApiError } from '../utils/apiError.js';

export function sanitizeAdmin(admin) {
  if (!admin) return null;
  const { passwordHash: _removed, ...safeAdmin } = admin;
  return safeAdmin;
}

export function issueAdminJwt(admin, rememberMe = false) {
  const expiresIn = rememberMe ? env.JWT_REMEMBER_EXPIRES_IN : env.JWT_EXPIRES_IN;
  const token = jwt.sign(
    {
      sub: admin.id,
      username: admin.username,
      tokenVersion: admin.tokenVersion,
    },
    env.JWT_SECRET,
    { expiresIn }
  );
  return { token, expiresIn };
}

export async function loginAdmin({ identifier, password, rememberMe = false }) {
  const normalized = identifier.trim().toLowerCase();
  const admin = await prisma.admin.findFirst({
    where: {
      OR: [{ email: normalized }, { username: normalized }],
    },
  });

  if (!admin || !(await bcrypt.compare(password, admin.passwordHash))) {
    throw new ApiError(401, 'Invalid email/username or password.');
  }

  const updated = await prisma.admin.update({
    where: { id: admin.id },
    data: { lastLoginAt: new Date() },
  });

  await prisma.verificationLog.create({
    data: {
      adminId: admin.id,
      actionType: 'ADMIN_LOGIN',
      actorName: admin.fullName,
      description: `Administrator signed in (${rememberMe ? 'extended session' : 'standard session'}).`,
      outcome: 'SUCCESS',
    },
  });

  const { token, expiresIn } = issueAdminJwt(updated, rememberMe);
  return {
    message: 'Login successful.',
    token,
    expiresIn,
    rememberMe,
    admin: sanitizeAdmin(updated),
  };
}

export async function logoutAdmin(admin) {
  await prisma.admin.update({
    where: { id: admin.id },
    data: { tokenVersion: { increment: 1 } },
  });

  await prisma.verificationLog.create({
    data: {
      adminId: admin.id,
      actionType: 'ADMIN_LOGOUT',
      actorName: admin.fullName,
      description: 'Administrator signed out and revoked active JWT session.',
      outcome: 'SUCCESS',
    },
  });

  return { message: 'Signed out successfully.' };
}

export async function changeAdminPassword(adminId, { currentPassword, newPassword }) {
  const admin = await prisma.admin.findUnique({ where: { id: adminId } });
  if (!admin) {
    throw new ApiError(404, 'Administrator account not found.');
  }

  const matches = await bcrypt.compare(currentPassword, admin.passwordHash);
  if (!matches) {
    throw new ApiError(401, 'Current password is incorrect.');
  }

  const newHash = await bcrypt.hash(newPassword, 10);
  const updated = await prisma.admin.update({
    where: { id: admin.id },
    data: {
      passwordHash: newHash,
      tokenVersion: { increment: 1 },
    },
  });

  await prisma.verificationLog.create({
    data: {
      adminId: admin.id,
      actionType: 'PASSWORD_CHANGED',
      actorName: admin.fullName,
      description: 'Updated administrator account password.',
      outcome: 'SUCCESS',
    },
  });

  const { token, expiresIn } = issueAdminJwt(updated, false);
  return {
    message: 'Password updated successfully.',
    token,
    expiresIn,
  };
}
