import { prisma } from '../config/prisma.js';
import { ApiError } from '../utils/apiError.js';

export async function listHistory({ search = '', status = 'All', actionType = '', dateFrom = '', dateTo = '', page = 1, limit = 10 }) {
  const where = {};

  if (search) {
    where.OR = [
      { description: { contains: search } },
      { referenceCode: { contains: search } },
      { actorName: { contains: search } },
    ];
  }

  if (actionType) {
    where.actionType = actionType;
  }

  if (status && status !== 'All') {
    where.outcome = status;
  }

  if (dateFrom || dateTo) {
    where.createdAt = {};
    if (dateFrom) where.createdAt.gte = new Date(`${dateFrom}T00:00:00.000Z`);
    if (dateTo) where.createdAt.lte = new Date(`${dateTo}T23:59:59.999Z`);
  }

  const today = new Date(`${new Date().toISOString().slice(0, 10)}T00:00:00.000Z`);

  const [total, logs, unreadNotifications, statsAgg] = await Promise.all([
    prisma.verificationLog.count({ where }),
    prisma.verificationLog.findMany({
      where,
      include: {
        statement: {
          select: {
            id: true,
            statementRefId: true,
            accountName: true,
            accountNumberMasked: true,
            verificationStatus: true,
            validUntil: true,
          },
        },
        qrVerification: {
          select: {
            id: true,
            verificationRef: true,
            publicUrl: true,
            status: true,
            scanCount: true,
          },
        },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.verificationLog.count({ where: { isRead: false } }),
    Promise.all([
      prisma.qRVerification.count(),
      prisma.qRVerification.count({ where: { status: 'Verified', expiresAt: { gte: today } } }),
      prisma.qRVerification.count({ where: { status: 'Pending', expiresAt: { gte: today } } }),
      prisma.qRVerification.count({
        where: {
          OR: [
            { status: 'Expired' },
            { status: { in: ['Verified', 'Pending'] }, expiresAt: { lt: today } },
          ],
        },
      }),
    ]),
  ]);

  const [totalGenerated, totalVerified, pendingVerification, expiredCodes] = statsAgg;

  return {
    logs: logs.map((l) => ({
      id: l.id,
      actionType: l.actionType,
      actorName: l.actorName,
      description: l.description,
      referenceCode: l.referenceCode,
      outcome: l.outcome,
      isRead: l.isRead,
      createdAt: l.createdAt.toISOString(),
      statement: l.statement,
      qrVerification: l.qrVerification,
    })),
    unreadNotifications,
    summary: {
      totalGenerated,
      totalVerified,
      pendingVerification,
      expiredCodes,
    },
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

export async function getHistoryById(id) {
  const log = await prisma.verificationLog.findUnique({
    where: { id },
    include: {
      statement: {
        select: {
          id: true,
          statementRefId: true,
          accountName: true,
          accountNumberMasked: true,
          currency: true,
          generationDate: true,
          validUntil: true,
          verificationStatus: true,
        },
      },
      qrVerification: {
        select: {
          id: true,
          verificationRef: true,
          publicUrl: true,
          status: true,
          expiresAt: true,
          scanCount: true,
        },
      },
    },
  });

  if (!log) {
    throw new ApiError(404, 'History record not found.');
  }

  return log;
}

export async function markAllHistoryNotificationsRead() {
  const result = await prisma.verificationLog.updateMany({
    where: { isRead: false },
    data: { isRead: true },
  });
  return {
    message: 'All notifications marked as read.',
    updatedCount: result.count,
    unreadNotifications: 0,
  };
}
