import { Router } from 'express';
import {
  generateQrController,
  getQrByIdController,
  listQrController,
  regenerateQrController,
} from '../controllers/qrController.js';
import { authenticateAdmin } from '../middleware/authMiddleware.js';
import { validateRequest } from '../middleware/validateMiddleware.js';
import { generateQrSchema, listQrQuerySchema } from '../validators/qrValidator.js';

const router = Router();
router.use(authenticateAdmin);

router.post('/generate', validateRequest({ body: generateQrSchema }), generateQrController);
router.get('/', validateRequest({ query: listQrQuerySchema }), listQrController);
router.get('/:id', getQrByIdController);
router.post('/:id/regenerate', regenerateQrController);

export default router;
