import { Router } from 'express';
import {
  getHistoryByIdController,
  listHistoryController,
  markHistoryReadController,
} from '../controllers/historyController.js';
import { authenticateAdmin } from '../middleware/authMiddleware.js';

const router = Router();
router.use(authenticateAdmin);

router.get('/', listHistoryController);
router.post('/mark-read', markHistoryReadController);
router.get('/:id', getHistoryByIdController);

export default router;
