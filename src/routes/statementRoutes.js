import { Router } from 'express';
import {
  createStatementController,
  deleteStatementController,
  downloadStatementDocumentController,
  getStatementByIdController,
  listStatementsController,
  suggestStatementRefController,
  updateStatementController,
  uploadStatementDocumentController,
} from '../controllers/statementController.js';
import { authenticateAdmin } from '../middleware/authMiddleware.js';
import { uploadStatementPdf } from '../middleware/uploadMiddleware.js';
import { validateRequest } from '../middleware/validateMiddleware.js';
import {
  createStatementSchema,
  listStatementsQuerySchema,
  updateStatementSchema,
} from '../validators/statementValidator.js';

const router = Router();
router.use(authenticateAdmin);

router.get('/suggest-ref', suggestStatementRefController);
router.get('/', validateRequest({ query: listStatementsQuerySchema }), listStatementsController);
router.post('/', uploadStatementPdf, validateRequest({ body: createStatementSchema }), createStatementController);
router.get('/:id', getStatementByIdController);
router.put('/:id', validateRequest({ body: updateStatementSchema }), updateStatementController);
router.delete('/:id', deleteStatementController);
router.post('/:id/document', uploadStatementPdf, uploadStatementDocumentController);
router.get('/:id/document', downloadStatementDocumentController);

export default router;
