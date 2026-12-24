import { prisma } from '../config/prisma.js';
import { ApiError } from '../utils/apiError.js';
import {
  buildPublicVerificationUrl,
  generateStatementRef,
  generateVerificationRef,
  hashAccountNumber,
  maskAccountNumber,
  resolvePublicVerificationUrl,
  sha256File,
} from '../utils/crypto.js';
import { removeFileSafe, verifyPdfMagicBytes } from '../utils/pdfUtils.js';

function formatPeriodDisplay(startIso, endIso) {
  const fmt = (iso) => {
    const d = new Date(`${iso}T00:00:00Z`);
    return d.toLocaleDateString('en-US', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });
  };
  return `${fmt(startIso)} - ${fmt(endIso)}`;
}

export function computeEffectiveStatus(savedStatus, validUntilDate) {
  if (savedStatus === 'Invalid' || savedStatus === 'Revoked') {
    return savedStatus;
  }
  const todayIso = new Date().toISOString().slice(0, 10);
  const expiryIso = validUntilDate instanceof Date ? validUntilDate.toISOString().slice(0, 10) : String(validUntilDate).slice(0, 10);
  if (savedStatus === 'Expired' || expiryIso < todayIso) {
    return 'Expired';
  }
  return savedStatus;
}

export function formatStatementResponse(statement) {
  if (!statement) return null;
  const doc = statement.documents?.[0] || null;
  const latestQr = statement.qrVerifications?.[0] || null;
  const effectiveStatus = computeEffectiveStatus(statement.verificationStatus, statement.validUntil);

  return {
    id: statement.id,
    statementRefId: statement.statementRefId,
    accountMasked: statement.accountNumberMasked,
    customerName: statement.accountName,
    openingBalance: statement.openingBalance.toFixed(2),
    closingBalance: statement.closingBalance.toFixed(2),
    generationDate: statement.generationDate.toISOString().slice(0, 10),
    statementPeriodStart: statement.statementPeriodStart.toISOString().slice(0, 10),
    statementPeriodEnd: statement.statementPeriodEnd.toISOString().slice(0, 10),
    statementPeriod: statement.statementPeriod,
    currency: statement.currency,
    issuedAt: statement.issuedAt.toISOString(),
    expiryDate: statement.validUntil.toISOString().slice(0, 10),
    status: effectiveStatus,
    isPasswordProtected: statement.isPasswordProtected,
    passwordInstruction: statement.passwordInstruction,
    customer: statement.customer
      ? {
          id: statement.customer.id,
          customerId: statement.customer.customerCode,
          accountName: statement.customer.accountName,
          fatherName: statement.customer.fatherName,
          motherName: statement.customer.motherName,
          spouse: statement.customer.spouse,
          mobile: statement.customer.mobile,
          address: statement.customer.address,
          accountMasked: statement.customer.accountNumberMasked,
          accountType: statement.customer.accountType,
          openingDate: statement.customer.openingDate.toISOString().slice(0, 10),
          lastTransaction: statement.customer.lastTransactionDate.toISOString().slice(0, 10),
        }
      : null,
    document: doc
      ? {
          id: doc.id,
          originalFilename: doc.originalFilename,
          fileSize: doc.fileSize,
          mimeType: doc.mimeType,
          sha256Hash: doc.sha256Hash,
          uploadedAt: doc.uploadedAt.toISOString(),
        }
      : null,
    qrVerification: latestQr
      ? {
          id: latestQr.id,
          verificationRef: latestQr.verificationRef,
          publicUrl: resolvePublicVerificationUrl(latestQr.publicUrl, statement.statementRefId),
          status: computeEffectiveStatus(latestQr.status, latestQr.expiresAt),
          expiresAt: latestQr.expiresAt.toISOString().slice(0, 10),
          scanCount: latestQr.scanCount,
          lastVerifiedAt: latestQr.lastVerifiedAt ? latestQr.lastVerifiedAt.toISOString() : null,
        }
      : null,
    createdAt: statement.createdAt.toISOString(),
    updatedAt: statement.updatedAt.toISOString(),
  };
}

export async function createStatement(payload, file, admin) {
  let pdfHash = null;
  if (file) {
    const validSig = await verifyPdfMagicBytes(file.path);
    if (!validSig) {
      await removeFileSafe(file.path);
      throw new ApiError(400, 'Invalid PDF file signature. Only genuine PDFs are accepted.');
    }
    pdfHash = await sha256File(file.path);
  }

  const statementRefId = payload.statementRefId || generateStatementRef();
  const duplicate = await prisma.bankStatement.findUnique({ where: { statementRefId } });
  if (duplicate) {
    if (file?.path) await removeFileSafe(file.path);
    throw new ApiError(409, 'A statement already exists with this Statement Reference ID.', {
      statementRefId: 'This Statement Reference ID already exists.',
    });
  }

  const accountMasked = maskAccountNumber(payload.accountNumber);
  const accountHash = hashAccountNumber(payload.accountNumber);
  const effectiveStatus = computeEffectiveStatus(payload.status, payload.expiryDate);
  const statementPeriod = formatPeriodDisplay(payload.statementPeriodStart, payload.statementPeriodEnd);
  const verificationRef = generateVerificationRef();
  const publicUrl = buildPublicVerificationUrl(statementRefId);

  try {
    const created = await prisma.$transaction(async (tx) => {
      const customer = await tx.customer.upsert({
        where: { customerCode: payload.customerId },
        update: {
          accountName: payload.customerName,
          fatherName: payload.fatherName,
          motherName: payload.motherName,
          spouse: payload.spouse || null,
          mobile: payload.mobile,
          address: payload.address,
          accountNumberMasked: accountMasked,
          accountNumberHash: accountHash,
          accountType: payload.accountType,
          openingDate: new Date(`${payload.openingDate}T00:00:00.000Z`),
          lastTransactionDate: new Date(`${payload.lastTransaction}T00:00:00.000Z`),
        },
        create: {
          customerCode: payload.customerId,
          accountName: payload.customerName,
          fatherName: payload.fatherName,
          motherName: payload.motherName,
          spouse: payload.spouse || null,
          mobile: payload.mobile,
          address: payload.address,
          accountNumberMasked: accountMasked,
          accountNumberHash: accountHash,
          accountType: payload.accountType,
          openingDate: new Date(`${payload.openingDate}T00:00:00.000Z`),
          lastTransactionDate: new Date(`${payload.lastTransaction}T00:00:00.000Z`),
        },
      });

      const stmt = await tx.bankStatement.create({
        data: {
          statementRefId,
          customerId: customer.id,
          createdByAdminId: admin?.id || null,
          accountNumberMasked: accountMasked,
          accountNumberHash: accountHash,
          accountName: payload.customerName,
          openingBalance: payload.openingBalance,
          closingBalance: payload.closingBalance,
          generationDate: new Date(`${payload.generationDate}T00:00:00.000Z`),
          statementPeriodStart: new Date(`${payload.statementPeriodStart}T00:00:00.000Z`),
          statementPeriodEnd: new Date(`${payload.statementPeriodEnd}T00:00:00.000Z`),
          statementPeriod,
          currency: payload.currency,
          validUntil: new Date(`${payload.expiryDate}T00:00:00.000Z`),
          verificationStatus: effectiveStatus,
          isPasswordProtected: Boolean(payload.isPasswordProtected),
          passwordInstruction: payload.isPasswordProtected ? payload.passwordInstruction || null : null,
        },
      });

      if (file && pdfHash) {
        await tx.statementDocument.create({
          data: {
            statementId: stmt.id,
            originalFilename: file.originalname || `${statementRefId}.pdf`,
            storedFilename: file.filename,
            storagePath: file.path,
            mimeType: 'application/pdf',
            fileSize: file.size,
            sha256Hash: pdfHash,
          },
        });
      }

      const qr = await tx.qRVerification.create({
        data: {
          statementId: stmt.id,
          createdByAdminId: admin?.id || null,
          verificationRef,
          publicUrl,
          status: effectiveStatus,
          expiresAt: new Date(`${payload.expiryDate}T00:00:00.000Z`),
        },
      });

      await tx.verificationLog.create({
        data: {
          statementId: stmt.id,
          qrVerificationId: qr.id,
          adminId: admin?.id || null,
          actionType: 'STATEMENT_CREATED',
          actorName: admin?.fullName || 'System Admin',
          description: `Created statement ${statementRefId} for ${payload.customerName} (${effectiveStatus})`,
          referenceCode: statementRefId,
          outcome: effectiveStatus,
        },
      });

      return tx.bankStatement.findUnique({
        where: { id: stmt.id },
        include: {
          customer: true,
          documents: true,
          qrVerifications: { orderBy: { createdAt: 'desc' }, take: 1 },
        },
      });
    });

    return formatStatementResponse(created);
  } catch (err) {
    if (file?.path) await removeFileSafe(file.path);
    throw err;
  }
}

export async function listStatements({ search, status, dateFrom, dateTo, page, limit }) {
  const andConditions = [];
  const today = new Date(`${new Date().toISOString().slice(0, 10)}T00:00:00.000Z`);

  if (search) {
    andConditions.push({
      OR: [
        { statementRefId: { contains: search } },
        { accountName: { contains: search } },
        { accountNumberMasked: { contains: search } },
        { qrVerifications: { some: { verificationRef: { contains: search } } } },
      ],
    });
  }

  if (status && status !== 'All') {
    if (status === 'Expired') {
      andConditions.push({
        OR: [
          { verificationStatus: 'Expired' },
          { verificationStatus: { in: ['Verified', 'Pending'] }, validUntil: { lt: today } },
        ],
      });
    } else if (status === 'Verified' || status === 'Pending') {
      andConditions.push({
        verificationStatus: status,
        validUntil: { gte: today },
      });
    } else {
      andConditions.push({ verificationStatus: status });
    }
  }

  if (dateFrom || dateTo) {
    const generationDate = {};
    if (dateFrom) generationDate.gte = new Date(`${dateFrom}T00:00:00.000Z`);
    if (dateTo) generationDate.lte = new Date(`${dateTo}T23:59:59.999Z`);
    andConditions.push({ generationDate });
  }

  const where = andConditions.length > 0 ? { AND: andConditions } : {};

  const [total, items] = await Promise.all([
    prisma.bankStatement.count({ where }),
    prisma.bankStatement.findMany({
      where,
      include: {
        customer: true,
        documents: true,
        qrVerifications: { orderBy: { createdAt: 'desc' }, take: 1 },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: (page - 1) * limit,
      take: limit,
    }),
  ]);

  return {
    records: items.map(formatStatementResponse),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

export async function getStatementById(id) {
  const stmt = await prisma.bankStatement.findUnique({
    where: { id },
    include: {
      customer: true,
      documents: true,
      qrVerifications: { orderBy: { createdAt: 'desc' } },
    },
  });
  if (!stmt) {
    throw new ApiError(404, 'Statement record not found.');
  }
  return formatStatementResponse(stmt);
}

export async function updateStatement(id, payload, admin) {
  const existing = await prisma.bankStatement.findUnique({
    where: { id },
    include: { customer: true },
  });
  if (!existing) {
    throw new ApiError(404, 'Statement record not found.');
  }

  const nextStatementRefId = payload.statementRefId?.trim() || existing.statementRefId;
  if (nextStatementRefId !== existing.statementRefId) {
    const refConflict = await prisma.bankStatement.findFirst({
      where: { statementRefId: nextStatementRefId, id: { not: id } },
    });
    if (refConflict) {
      throw new ApiError(409, 'A statement already exists with this Statement Reference ID.', {
        statementRefId: 'This Statement Reference ID already exists.',
      });
    }
  }

  const nextCustomerCode = payload.customerId?.trim() || existing.customer.customerCode;
  if (nextCustomerCode !== existing.customer.customerCode) {
    const custConflict = await prisma.customer.findFirst({
      where: { customerCode: nextCustomerCode, id: { not: existing.customerId } },
    });
    if (custConflict) {
      throw new ApiError(409, 'Another customer already uses this Customer ID.', {
        customerId: 'This Customer ID is already assigned to another customer.',
      });
    }
  }

  const nextGenDate = payload.generationDate || existing.generationDate.toISOString().slice(0, 10);
  const nextExpiry = payload.expiryDate || existing.validUntil.toISOString().slice(0, 10);
  const nextStatus = payload.status || existing.verificationStatus;
  const effectiveStatus = computeEffectiveStatus(nextStatus, nextExpiry);

  const nextStart = payload.statementPeriodStart || existing.statementPeriodStart.toISOString().slice(0, 10);
  const nextEnd = payload.statementPeriodEnd || existing.statementPeriodEnd.toISOString().slice(0, 10);
  const nextOpeningDate = payload.openingDate || existing.customer.openingDate.toISOString().slice(0, 10);
  const nextLastTx = payload.lastTransaction || existing.customer.lastTransactionDate.toISOString().slice(0, 10);

  const dateErrors = {};
  if (nextEnd < nextStart) {
    dateErrors.statementPeriodEnd = 'Statement Period End date cannot precede Start date.';
  }
  if (nextExpiry < nextGenDate) {
    dateErrors.expiryDate = 'Valid Until cannot precede Statement Generation Date.';
  }
  if (nextLastTx < nextOpeningDate) {
    dateErrors.lastTransaction = 'Last Transaction Date cannot precede Opening Date.';
  }
  if (Object.keys(dateErrors).length > 0) {
    throw new ApiError(400, 'Request validation failed.', dateErrors);
  }

  const nextAccountFields = payload.accountNumber
    ? {
        accountNumberMasked: maskAccountNumber(payload.accountNumber),
        accountNumberHash: hashAccountNumber(payload.accountNumber),
      }
    : null;

  const refChanged = nextStatementRefId !== existing.statementRefId;
  const nextPublicUrl = refChanged ? buildPublicVerificationUrl(nextStatementRefId) : null;

  const updated = await prisma.$transaction(async (tx) => {
    if (
      payload.customerId ||
      payload.customerName ||
      payload.fatherName ||
      payload.motherName ||
      payload.spouse !== undefined ||
      payload.mobile ||
      payload.address ||
      payload.accountType ||
      payload.openingDate ||
      payload.lastTransaction ||
      nextAccountFields
    ) {
      await tx.customer.update({
        where: { id: existing.customerId },
        data: {
          ...(payload.customerId ? { customerCode: nextCustomerCode } : {}),
          ...(payload.customerName ? { accountName: payload.customerName } : {}),
          ...(payload.fatherName ? { fatherName: payload.fatherName } : {}),
          ...(payload.motherName ? { motherName: payload.motherName } : {}),
          ...(payload.spouse !== undefined ? { spouse: payload.spouse || null } : {}),
          ...(payload.mobile ? { mobile: payload.mobile } : {}),
          ...(payload.address ? { address: payload.address } : {}),
          ...(payload.accountType ? { accountType: payload.accountType } : {}),
          ...(payload.openingDate ? { openingDate: new Date(`${nextOpeningDate}T00:00:00.000Z`) } : {}),
          ...(payload.lastTransaction ? { lastTransactionDate: new Date(`${nextLastTx}T00:00:00.000Z`) } : {}),
          ...(nextAccountFields || {}),
        },
      });
    }

    const statement = await tx.bankStatement.update({
      where: { id },
      data: {
        ...(refChanged ? { statementRefId: nextStatementRefId } : {}),
        ...(payload.customerName ? { accountName: payload.customerName } : {}),
        ...(nextAccountFields || {}),
        ...(payload.openingBalance !== undefined ? { openingBalance: payload.openingBalance } : {}),
        ...(payload.closingBalance !== undefined ? { closingBalance: payload.closingBalance } : {}),
        generationDate: new Date(`${nextGenDate}T00:00:00.000Z`),
        statementPeriodStart: new Date(`${nextStart}T00:00:00.000Z`),
        statementPeriodEnd: new Date(`${nextEnd}T00:00:00.000Z`),
        statementPeriod: formatPeriodDisplay(nextStart, nextEnd),
        ...(payload.currency ? { currency: payload.currency } : {}),
        validUntil: new Date(`${nextExpiry}T00:00:00.000Z`),
        verificationStatus: effectiveStatus,
        ...(payload.isPasswordProtected !== undefined
          ? { isPasswordProtected: Boolean(payload.isPasswordProtected) }
          : {}),
        ...(payload.passwordInstruction !== undefined
          ? { passwordInstruction: payload.passwordInstruction || null }
          : {}),
      },
    });

    await tx.qRVerification.updateMany({
      where: { statementId: id },
      data: {
        status: effectiveStatus,
        expiresAt: new Date(`${nextExpiry}T00:00:00.000Z`),
        ...(nextPublicUrl ? { publicUrl: nextPublicUrl } : {}),
      },
    });

    await tx.verificationLog.create({
      data: {
        statementId: id,
        adminId: admin?.id || null,
        actionType: 'STATEMENT_UPDATED',
        actorName: admin?.fullName || 'System Admin',
        description: `Updated statement ${statement.statementRefId} (${effectiveStatus})`,
        referenceCode: statement.statementRefId,
        outcome: effectiveStatus,
      },
    });

    return tx.bankStatement.findUnique({
      where: { id },
      include: {
        customer: true,
        documents: true,
        qrVerifications: { orderBy: { createdAt: 'desc' }, take: 1 },
      },
    });
  });

  return formatStatementResponse(updated);
}

export async function deleteStatement(id, admin) {
  const existing = await prisma.bankStatement.findUnique({
    where: { id },
    include: { documents: true },
  });

  if (!existing) {
    throw new ApiError(404, 'Statement record not found.');
  }

  const filePaths = existing.documents.map((d) => d.storagePath);

  await prisma.$transaction(async (tx) => {
    await tx.verificationLog.create({
      data: {
        statementId: null,
        adminId: admin?.id || null,
        actionType: 'STATEMENT_DELETED',
        actorName: admin?.fullName || 'System Admin',
        description: `Deleted statement ${existing.statementRefId} (${existing.accountName})`,
        referenceCode: existing.statementRefId,
        outcome: 'DELETED',
      },
    });

    await tx.bankStatement.delete({ where: { id } });
  });

  await Promise.all(filePaths.map((p) => removeFileSafe(p)));

  return { message: 'Statement and associated documents/QR records deleted successfully.' };
}
