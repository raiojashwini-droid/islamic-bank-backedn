import fs from 'node:fs';
import path from 'node:path';
import { env } from '../config/env.js';
import { prisma } from '../config/prisma.js';
import { ApiError } from '../utils/apiError.js';
import {
  compareUploadedPdfWithRecord,
  getPublicDocumentForDownload,
  verifyPublicStatement,
} from '../services/publicService.js';

export async function publicSettingsController(_req, res, next) {
  try {
    const sys = await prisma.systemSettings.upsert({ where: { id: 1 }, update: {}, create: { id: 1 } });
    return res.json({
      systemSettings: {
        displayName: sys.displayName,
        subtitle: sys.subtitle,
        logoUrl: sys.logoPath ? `/api/public/logo/${sys.logoPath}` : '',
        primaryColor: sys.primaryColor,
        defaultExpiryDays: sys.defaultExpiryDays,
        autoExpireEnabled: sys.autoExpireEnabled,
      },
    });
  } catch (err) {
    return next(err);
  }
}

export function publicLogoController(req, res, next) {
  try {
    const safeFile = path.basename(req.params.filename || '');
    const fullPath = path.join(env.LOGOS_STORAGE_DIR, safeFile);
    if (!safeFile || !fs.existsSync(fullPath)) {
      throw new ApiError(404, 'Logo asset not found.');
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.sendFile(fullPath);
  } catch (err) {
    return next(err);
  }
}

export async function publicVerifyController(req, res, next) {
  try {
    const data = await verifyPublicStatement(req.params.referenceId, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
    if (!data.found) {
      return res.status(404).json(data);
    }
    return res.json(data);
  } catch (err) {
    return next(err);
  }
}

export async function publicDownloadDocumentController(req, res, next) {
  try {
    const doc = await getPublicDocumentForDownload(req.params.referenceId);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (doc.buffer) {
      const safeName = String(doc.originalFilename || 'statement.pdf').replace(/["\r\n]/g, '');
      res.setHeader('Content-Type', doc.mimeType || 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
      res.setHeader('Content-Length', String(doc.buffer.length));
      return res.send(doc.buffer);
    }
    return res.download(doc.storagePath, doc.originalFilename);
  } catch (err) {
    return next(err);
  }
}

export async function publicComparePdfController(req, res, next) {
  try {
    const data = await compareUploadedPdfWithRecord(req.params.referenceId, req.file, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
    return res.json(data);
  } catch (err) {
    return next(err);
  }
}
