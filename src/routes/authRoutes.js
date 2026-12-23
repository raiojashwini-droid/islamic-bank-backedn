import { Router } from 'express';
import {
  changePasswordController,
  demoCredentialsController,
  loginController,
  logoutController,
  meController,
} from '../controllers/authController.js';
import { authenticateAdmin } from '../middleware/authMiddleware.js';
import { authRateLimiter, publicRateLimiter } from '../middleware/rateLimiter.js';
import { validateRequest } from '../middleware/validateMiddleware.js';
import { changePasswordSchema, loginSchema } from '../validators/authValidator.js';

const router = Router();

router.get('/demo-credentials', publicRateLimiter, demoCredentialsController);
router.post('/login', authRateLimiter, validateRequest({ body: loginSchema }), loginController);
router.post('/logout', authenticateAdmin, logoutController);
router.get('/me', authenticateAdmin, meController);
router.put(
  '/change-password',
  authenticateAdmin,
  validateRequest({ body: changePasswordSchema }),
  changePasswordController
);

export default router;
