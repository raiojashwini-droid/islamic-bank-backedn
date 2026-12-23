import { prisma } from '../config/prisma.js';
import { ApiError } from '../utils/apiError.js';
import { sha256File } from '../utils/crypto.js';
import { removeFileSafe, verifyPdfMagicBytes } from '../utils/pdfUtils.js';

export async function attachPdfDocumentToStatement({ statementId, file, admin }) {
  if (!file) {
    throw new ApiError(400, 'Please upload a valid PDF document.');
  }

  const isValidPdf = await verifyPdfMagicBytes(file.path);
  if (!isValidPdf) {
    await removeFileSafe(file.path);
    throw new ApiError(400, 'Invalid file signature. Uploaded file must be a genuine PDF (%PDF-).');
  }

  const sha256Hash = await sha256File(file.path);
  const statement = await prisma.bankStatement.findUnique({
    where: { id: statementId },
    include: { documents: true },
  });

  if (!statement) {
    await removeFileSafe(file.path);
    throw new ApiError(404, 'Statement record not found.');
  }

  // Delete prior PDF file safely if replacing an existing statement document
  const previousFiles = statement.documents.map((doc) => doc.storagePath);

  const document = await prisma.$transaction(async (tx) => {
    if (previousFiles.length > 0) {
      await tx.statementDocument.deleteMany({ where: { statementId } });
    }
    const createdDoc = await tx.statementDocument.create({
      data: {
        statementId,
        originalFilename: file.originalname || `${statement.statementRefId}.pdf`,
        storedFilename: file.filename,
        storagePath: file.path,
        mimeType: 'application/pdf',
        fileSize: file.size,
        sha256Hash,
      },
    });
    await tx.verificationLog.create({
      data: {
        statementId,
        adminId: admin?.id || null,
        actionType: 'DOCUMENT_UPLOADED',
        actorName: admin?.fullName || 'System Admin',
        description: `Uploaded PDF document (${createdDoc.originalFilename}) for ${statement.statementRefId}`,
        referenceCode: statement.statementRefId,
        outcome: 'SUCCESS',
      },
    });
    return createdDoc;
  });

  await Promise.all(previousFiles.map((p) => removeFileSafe(p)));

  return {
    id: document.id,
    originalFilename: document.originalFilename,
    fileSize: document.fileSize,
    mimeType: document.mimeType,
    sha256Hash: document.sha256Hash,
    uploadedAt: document.uploadedAt,
  };
}
