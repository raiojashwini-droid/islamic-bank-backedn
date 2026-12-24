import QRCode from 'qrcode';
import { prisma } from '../config/prisma.js';
import { ApiError } from '../utils/apiError.js';
import {
  buildPublicVerificationUrl,
  generateVerificationRef,
  resolvePublicVerificationUrl,
} from '../utils/crypto.js';
import { computeEffectiveStatus } from './statementService.js';

async function buildQrMedia(url) {
  const [qrPngDataUrl, qrSvg] = await Promise.all([
    QRCode.toDataURL(url, {
      width: 512,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: { dark: '#0a2e1a', light: '#ffffff' },
    }),
    QRCode.toString(url, {
      type: 'svg',
      margin: 2,
      errorCorrectionLevel: 'M',
      color: { dark: '#0a2e1a', light: '#ffffff' },
    }),
  ]);
  return { qrPngDataUrl, qrSvg };
}

function formatQrRecord(qr, media = null) {
  const effectiveStatus = computeEffectiveStatus(qr.status, qr.expiresAt);
  const publicUrl = resolvePublicVerificationUrl(qr.publicUrl, qr.statement?.statementRefId);
  return {
    id: qr.id,
    statementId: qr.statementId,
    statementRefId: qr.statement?.statementRefId || null,
    customerName: qr.statement?.accountName || null,
    accountMasked: qr.statement?.accountNumberMasked || null,
    verificationRef: qr.verificationRef,
    publicUrl,
    status: effectiveStatus,
    expiresAt: qr.expiresAt.toISOString().slice(0, 10),
    scanCount: qr.scanCount,
    lastVerifiedAt: qr.lastVerifiedAt ? qr.lastVerifiedAt.toISOString() : null,
    createdAt: qr.createdAt.toISOString(),
    updatedAt: qr.updatedAt.toISOString(),
    ...(media || {}),
  };
}

export async function generateQrForStatement({ statementId, statementRefId, expiresAt, status }, admin) {
  const statement = await prisma.bankStatement.findFirst({
    where: statementId ? { id: statementId } : { statementRefId },
  });

  if (!statement) {
    throw new ApiError(404, 'Target statement record was not found.');
  }

  let verificationRef = generateVerificationRef();
  while (await prisma.qRVerification.findUnique({ where: { verificationRef } })) {
    verificationRef = generateVerificationRef();
  }

  const publicUrl = buildPublicVerificationUrl(statement.statementRefId);
  const expiryDate = expiresAt ? new Date(`${expiresAt}T00:00:00.000Z`) : statement.validUntil;
  const effectiveStatus = computeEffectiveStatus(status || statement.verificationStatus, expiryDate);

  const created = await prisma.$transaction(async (tx) => {
    const qr = await tx.qRVerification.create({
      data: {
        statementId: statement.id,
        createdByAdminId: admin?.id || null,
        verificationRef,
        publicUrl,
        status: effectiveStatus,
        expiresAt: expiryDate,
      },
      include: { statement: true },
    });

    await tx.verificationLog.create({
      data: {
        statementId: statement.id,
        qrVerificationId: qr.id,
        adminId: admin?.id || null,
        actionType: 'QR_GENERATED',
        actorName: admin?.fullName || 'System Admin',
        description: `Generated QR verification ${verificationRef} for ${statement.statementRefId}`,
        referenceCode: statement.statementRefId,
        outcome: effectiveStatus,
      },
    });

    return qr;
  });

  const media = await buildQrMedia(created.publicUrl);
  return formatQrRecord(created, media);
}

export async function getQrById(id) {
  const qr = await prisma.qRVerification.findUnique({
    where: { id },
    include: { statement: true },
  });
  if (!qr) {
    throw new ApiError(404, 'QR verification record not found.');
  }
  const effectiveUrl = resolvePublicVerificationUrl(qr.publicUrl, qr.statement?.statementRefId);
  const media = await buildQrMedia(effectiveUrl);
  return formatQrRecord({ ...qr, publicUrl: effectiveUrl }, media);
}

export async function listQrRecords({ search, status, page, limit }) {
  const where = {};

  if (search) {
    where.OR = [
      { verificationRef: { contains: search } },
      { statement: { statementRefId: { contains: search } } },
      { statement: { accountName: { contains: search } } },
    ];
  }

  if (status && status !== 'All') {
    where.status = status;
  }

  const [total, rows] = await Promise.all([
    prisma.qRVerification.count({ where }),
    prisma.qRVerification.findMany({
      where,
      include: { statement: true },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: (page - 1) * limit,
      take: limit,
    }),
  ]);

  return {
    records: rows.map((row) => formatQrRecord(row)),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

export async function regenerateQr(id, admin) {
  const existing = await prisma.qRVerification.findUnique({
    where: { id },
    include: { statement: true },
  });
  if (!existing) {
    throw new ApiError(404, 'QR verification record not found.');
  }

  let nextRef = generateVerificationRef();
  while (await prisma.qRVerification.findUnique({ where: { verificationRef: nextRef } })) {
    nextRef = generateVerificationRef();
  }

  const publicUrl = buildPublicVerificationUrl(existing.statement.statementRefId);
  const effectiveStatus = computeEffectiveStatus(existing.status, existing.expiresAt);

  const updated = await prisma.$transaction(async (tx) => {
    const qr = await tx.qRVerification.update({
      where: { id },
      data: {
        verificationRef: nextRef,
        publicUrl,
        status: effectiveStatus,
      },
      include: { statement: true },
    });

    await tx.verificationLog.create({
      data: {
        statementId: existing.statementId,
        qrVerificationId: id,
        adminId: admin?.id || null,
        actionType: 'QR_REGENERATED',
        actorName: admin?.fullName || 'System Admin',
        description: `Regenerated QR verification reference ${nextRef} for ${existing.statement.statementRefId}`,
        referenceCode: existing.statement.statementRefId,
        outcome: effectiveStatus,
      },
    });

    return qr;
  });

  const media = await buildQrMedia(updated.publicUrl);
  return formatQrRecord(updated, media);
}
