import { attachPdfDocumentToStatement } from '../services/documentService.js';
import {
  createStatement,
  deleteStatement,
  getStatementById,
  listStatements,
  updateStatement,
} from '../services/statementService.js';
import { prisma } from '../config/prisma.js';
import { ApiError } from '../utils/apiError.js';
import { generateStatementRef } from '../utils/crypto.js';

export function suggestStatementRefController(_req, res) {
  return res.json({ suggestedRef: generateStatementRef() });
}

export async function createStatementController(req, res, next) {
  try {
    const record = await createStatement(req.body, req.file || null, req.admin);
    return res.status(201).json({
      message: 'Statement record created successfully.',
      statement: record,
    });
  } catch (err) {
    return next(err);
  }
}

export async function listStatementsController(req, res, next) {
  try {
    const data = await listStatements(req.query);
    return res.json(data);
  } catch (err) {
    return next(err);
  }
}

export async function getStatementByIdController(req, res, next) {
  try {
    const id = parseInt(req.params.id, 10);
    if (!id) throw new ApiError(400, 'Invalid statement ID.');
    const statement = await getStatementById(id);
    return res.json({ statement });
  } catch (err) {
    return next(err);
  }
}

export async function updateStatementController(req, res, next) {
  try {
    const id = parseInt(req.params.id, 10);
    if (!id) throw new ApiError(400, 'Invalid statement ID.');
    const statement = await updateStatement(id, req.body, req.admin);
    return res.json({ message: 'Statement updated successfully.', statement });
  } catch (err) {
    return next(err);
  }
}

export async function deleteStatementController(req, res, next) {
  try {
    const id = parseInt(req.params.id, 10);
    if (!id) throw new ApiError(400, 'Invalid statement ID.');
    const result = await deleteStatement(id, req.admin);
    return res.json(result);
  } catch (err) {
    return next(err);
  }
}

export async function uploadStatementDocumentController(req, res, next) {
  try {
    const id = parseInt(req.params.id, 10);
    if (!id) throw new ApiError(400, 'Invalid statement ID.');
    const document = await attachPdfDocumentToStatement({
      statementId: id,
      file: req.file,
      admin: req.admin,
    });
    return res.status(201).json({ message: 'Statement PDF uploaded successfully.', document });
  } catch (err) {
    return next(err);
  }
}

export async function downloadStatementDocumentController(req, res, next) {
  try {
    const id = parseInt(req.params.id, 10);
    if (!id) throw new ApiError(400, 'Invalid statement ID.');
    const doc = await prisma.statementDocument.findUnique({ where: { statementId: id } });
    if (!doc) throw new ApiError(404, 'No PDF document attached to this statement.');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.download(doc.storagePath, doc.originalFilename);
  } catch (err) {
    return next(err);
  }
}
