import { Router } from 'express';
import {
  getSettingsController,
  resetLogoController,
  updateSettingsController,
  uploadLogoController,
} from '../controllers/settingsController.js';
import { authenticateAdmin } from '../middleware/authMiddleware.js';
import { uploadLogoImage } from '../middleware/uploadMiddleware.js';
import { validateRequest } from '../middleware/validateMiddleware.js';
import { updateSettingsSchema } from '../validators/settingsValidator.js';

const router = Router();
router.use(authenticateAdmin);

router.get('/', getSettingsController);
router.put('/', validateRequest({ body: updateSettingsSchema }), updateSettingsController);
router.post('/logo', uploadLogoImage, uploadLogoController);
router.delete('/logo', resetLogoController);

export default router;
