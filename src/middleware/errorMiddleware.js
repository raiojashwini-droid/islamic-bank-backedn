import { env } from '../config/env.js';
import { logger } from '../utils/logger.js';
import { removeFileSafe } from '../utils/pdfUtils.js';

export async function errorHandler(err, req, res, next) {
  if (req.file?.path) {
    await removeFileSafe(req.file.path);
  }

  if (res.headersSent) {
    return next(err);
  }

  if (err?.code === 'LIMIT_FILE_SIZE') {
    return res.status(400).json({ error: `Uploaded file exceeds size limit (${env.MAX_PDF_SIZE_MB} MB max for PDFs).` });
  }

  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Malformed JSON request payload.' });
  }

  if (err?.code === 'P2002') {
    return res.status(409).json({ error: 'A record with the same unique identifier already exists.' });
  }

  if (err?.code === 'P2025') {
    return res.status(404).json({ error: 'Requested record was not found.' });
  }

  const status = err?.statusCode || err?.status || 500;
  if (status >= 500) {
    logger.error('Unhandled backend error', { status, message: err?.message, path: req.originalUrl });
  }

  return res.status(status).json({
    error: status >= 500 && env.NODE_ENV === 'production' ? 'Internal server error.' : err?.message || 'Error',
    ...(err?.fieldErrors ? { fieldErrors: err.fieldErrors } : {}),
  });
}
