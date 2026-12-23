import fs from 'node:fs/promises';
import { prisma } from '../config/prisma.js';
import { ApiError } from '../utils/apiError.js';
import { sha256Buffer, sha256File } from '../utils/crypto.js';
import { removeFileSafe, verifyPdfMagicBytes } from '../utils/pdfUtils.js';
import { buildVerifiedStatementPdf } from '../utils/statementPdf.js';
import { computeEffectiveStatus } from './statementService.js';

async function findStatementByReference(referenceId) {
  const key = decodeURIComponent(String(referenceId || '')).trim();
  if (!key) return null;

  return prisma.bankStatement.findFirst({
    where: {
      OR: [
        { statementRefId: key },
        { qrVerifications: { some: { verificationRef: key } } },
      ],
    },
    include: {
      customer: true,
      documents: true,
      qrVerifications: { orderBy: { createdAt: 'desc' }, take: 1 },
    },
  });
}

async function getPublicIssuerSettings() {
  const sys = await prisma.systemSettings.findUnique({ where: { id: 1 } });
  return {
    displayName: sys?.displayName || 'Islami Bank Bangladesh PLC',
    subtitle: sys?.subtitle || 'Bank Statement QR Verification Portal',
    logoUrl: sys?.logoPath ? `/api/public/logo/${sys.logoPath}` : '',
    primaryColor: sys?.primaryColor || '#14532d',
  };
}

export async function verifyPublicStatement(referenceId, requestMeta = {}) {
  const [statement, issuer] = await Promise.all([
    findStatementByReference(referenceId),
    getPublicIssuerSettings(),
  ]);

  if (!statement) {
    return {
      found: false,
      isAuthentic: false,
      status: 'Invalid',
      badgeLabel: 'INVALID',
      submittedReference: String(referenceId || '').trim(),
      message: 'Statement not found for the provided verification reference.',
      issuer,
    };
  }

  const qr = statement.qrVerifications?.[0] || null;
  const doc = statement.documents?.[0] || null;
  const effectiveStatus = computeEffectiveStatus(
    qr?.status || statement.verificationStatus,
    qr?.expiresAt || statement.validUntil
  );

  const now = new Date();
  let scanCount = qr?.scanCount || 0;

  if (qr) {
    const updatedQr = await prisma.qRVerification.update({
      where: { id: qr.id },
      data: {
        scanCount: { increment: 1 },
        lastVerifiedAt: now,
        status: effectiveStatus,
      },
    });
    scanCount = updatedQr.scanCount;
  }

  await prisma.verificationLog.create({
    data: {
      statementId: statement.id,
      qrVerificationId: qr?.id || null,
      actionType: 'PUBLIC_VERIFICATION',
      actorName: 'Public Verifier',
      description: `Public verification check (${effectiveStatus}) for ${statement.statementRefId}`,
      referenceCode: statement.statementRefId,
      outcome: effectiveStatus,
      ipAddress: requestMeta.ipAddress || null,
      userAgent: requestMeta.userAgent ? String(requestMeta.userAgent).slice(0, 250) : null,
    },
  });

  const badgeLabel =
    effectiveStatus === 'Verified'
      ? 'VALID'
      : effectiveStatus === 'Pending'
        ? 'PENDING'
        : effectiveStatus === 'Expired'
          ? 'EXPIRED'
          : 'INVALID';

  return {
    found: true,
    isAuthentic: effectiveStatus === 'Verified',
    status: effectiveStatus,
    badgeLabel,
    checkedAt: now.toISOString(),
    record: {
      statementRefId: statement.statementRefId,
      verificationRef: qr?.verificationRef || statement.statementRefId,
      accountNumber: statement.accountNumberMasked,
      accountName: statement.accountName,
      openingBalance: statement.openingBalance.toFixed(2),
      closingBalance: statement.closingBalance.toFixed(2),
      generationDate: statement.generationDate.toISOString().slice(0, 10),
      statementPeriod: statement.statementPeriod,
      statementPeriodStart: statement.statementPeriodStart.toISOString().slice(0, 10),
      statementPeriodEnd: statement.statementPeriodEnd.toISOString().slice(0, 10),
      currency: statement.currency,
      issuedAt: statement.issuedAt.toISOString(),
      validUntil: statement.validUntil.toISOString().slice(0, 10),
      scanCount,
      lastVerifiedAt: now.toISOString(),
      customer: {
        customerId: statement.customer.customerCode,
        fatherName: statement.customer.fatherName,
        motherName: statement.customer.motherName,
        spouse: statement.customer.spouse,
        mobile: statement.customer.mobile,
        address: statement.customer.address,
        accountNumber: statement.accountNumberMasked,
        openingDate: statement.customer.openingDate.toISOString().slice(0, 10),
        lastTransaction: statement.customer.lastTransactionDate.toISOString().slice(0, 10),
        accountType: statement.customer.accountType,
      },
      document: doc
        ? {
            available: true,
            originalFilename: doc.originalFilename,
            fileSize: doc.fileSize,
            mimeType: doc.mimeType,
            sha256Hash: doc.sha256Hash,
            uploadedAt: doc.uploadedAt.toISOString(),
            isPasswordProtected: statement.isPasswordProtected,
            passwordInstruction: statement.isPasswordProtected ? statement.passwordInstruction : null,
          }
        : {
            available: false,
            isPasswordProtected: statement.isPasswordProtected,
            passwordInstruction: statement.isPasswordProtected ? statement.passwordInstruction : null,
          },
    },
    issuer,
  };
}

export async function getPublicDocumentForDownload(referenceId) {
  const statement = await findStatementByReference(referenceId);
  if (!statement) {
    throw new ApiError(404, 'Statement record not found.');
  }

  const qr = statement.qrVerifications?.[0] || null;
  const effectiveStatus = computeEffectiveStatus(
    qr?.status || statement.verificationStatus,
    qr?.expiresAt || statement.validUntil
  );

  if (effectiveStatus !== 'Verified') {
    throw new ApiError(403, `Public document download is unavailable because statement status is ${effectiveStatus}.`);
  }

  const doc = statement.documents?.[0];
  if (!doc) {
    const issuer = await getPublicIssuerSettings();
    const buffer = buildVerifiedStatementPdf({ statement, qr, issuer });
    return {
      buffer,
      originalFilename: `${statement.statementRefId}.pdf`,
      mimeType: 'application/pdf',
      sha256Hash: sha256Buffer(buffer),
    };
  }

  try {
    await fs.access(doc.storagePath);
  } catch {
    throw new ApiError(404, 'Archived statement PDF file could not be located in private storage.');
  }

  const liveSha256 = await sha256File(doc.storagePath);
  if (liveSha256 !== doc.sha256Hash) {
    throw new ApiError(409, 'Archived document failed SHA-256 integrity verification before download.');
  }

  return {
    storagePath: doc.storagePath,
    originalFilename: doc.originalFilename,
    mimeType: doc.mimeType,
    sha256Hash: liveSha256,
  };
}

export async function compareUploadedPdfWithRecord(referenceId, tempFile, requestMeta = {}) {
  if (!tempFile) {
    throw new ApiError(400, 'Please upload a PDF file to compare.');
  }

  try {
    const isPdf = await verifyPdfMagicBytes(tempFile.path);
    if (!isPdf) {
      throw new ApiError(400, 'Uploaded comparison file does not have a valid PDF signature (%PDF-).');
    }

    const uploadedSha256 = await sha256File(tempFile.path);
    const statement = await findStatementByReference(referenceId);

    if (!statement) {
      throw new ApiError(404, 'Statement record not found for comparison.');
    }

    const qr = statement.qrVerifications?.[0] || null;
    const effectiveStatus = computeEffectiveStatus(
      qr?.status || statement.verificationStatus,
      qr?.expiresAt || statement.validUntil
    );

    const doc = statement.documents?.[0];
    if (!doc) {
      throw new ApiError(404, 'No original bank statement PDF hash is registered for comparison.');
    }

    const hashMatches = uploadedSha256 === doc.sha256Hash;
    const outcome = hashMatches && effectiveStatus === 'Verified' ? 'MATCH' : 'MISMATCH';

    await prisma.verificationLog.create({
      data: {
        statementId: statement.id,
        qrVerificationId: qr?.id || null,
        actionType: 'PDF_COMPARE',
        actorName: 'Public Verifier',
        description: `PDF SHA-256 comparison result: ${outcome} (${statement.statementRefId})`,
        referenceCode: statement.statementRefId,
        outcome,
        ipAddress: requestMeta.ipAddress || null,
        userAgent: requestMeta.userAgent ? String(requestMeta.userAgent).slice(0, 250) : null,
      },
    });

    return {
      result: outcome,
      matched: outcome === 'MATCH',
      statementStatus: effectiveStatus,
      uploadedSha256,
      registeredSha256: doc.sha256Hash,
      message:
        outcome === 'MATCH'
          ? 'SHA-256 hash matches the stored statement document hash in the database.'
          : !hashMatches
            ? 'SHA-256 mismatch: the uploaded PDF differs from the stored document hash.'
            : `SHA-256 hash matched, but the statement status is ${effectiveStatus} and cannot be treated as VALID.`,
    };
  } finally {
    await removeFileSafe(tempFile.path);
  }
}
