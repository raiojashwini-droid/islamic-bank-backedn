import { Router } from 'express';
import {
  publicComparePdfController,
  publicDownloadDocumentController,
  publicLogoController,
  publicSettingsController,
  publicVerifyController,
} from '../controllers/publicController.js';
import { publicRateLimiter } from '../middleware/rateLimiter.js';
import { uploadTempComparisonPdf } from '../middleware/uploadMiddleware.js';

const router = Router();
router.use(publicRateLimiter);

router.get('/settings', publicSettingsController);
router.get('/logo/:filename', publicLogoController);
router.get('/verify/:referenceId', publicVerifyController);
router.get('/verify/:referenceId/document', publicDownloadDocumentController);
router.post('/verify/:referenceId/compare', uploadTempComparisonPdf, publicComparePdfController);

export default router;
