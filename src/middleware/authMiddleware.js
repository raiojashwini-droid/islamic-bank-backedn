import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { prisma } from '../config/prisma.js';
import { ApiError } from '../utils/apiError.js';

export async function authenticateAdmin(req, _res, next) {
  try {
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) {
      return next(new ApiError(401, 'Authentication required. Please sign in.'));
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      return next(new ApiError(401, 'Authentication token is missing.'));
    }

    const decoded = jwt.verify(token, env.JWT_SECRET);
    const admin = await prisma.admin.findUnique({
      where: { id: Number(decoded.sub) },
      select: {
        id: true,
        username: true,
        email: true,
        fullName: true,
        role: true,
        department: true,
        phone: true,
        bio: true,
        tokenVersion: true,
        lastLoginAt: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    if (!admin || admin.tokenVersion !== decoded.tokenVersion) {
      return next(new ApiError(401, 'Session expired or revoked. Please sign in again.'));
    }

    req.admin = admin;
    return next();
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return next(new ApiError(401, 'Your session has expired. Please sign in again.'));
    }
    return next(new ApiError(401, 'Invalid authentication token.'));
  }
}
