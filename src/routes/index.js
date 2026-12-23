import { Router } from 'express';
import authRoutes from './authRoutes.js';
import statementRoutes from './statementRoutes.js';
import qrRoutes from './qrRoutes.js';
import publicRoutes from './publicRoutes.js';
import historyRoutes from './historyRoutes.js';
import settingsRoutes from './settingsRoutes.js';

const router = Router();

router.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'islami-bank-qr-verification-backend',
    timestamp: new Date().toISOString(),
  });
});

router.use('/auth', authRoutes);
router.use('/statements', statementRoutes);
router.use('/qr', qrRoutes);
router.use('/public', publicRoutes);
router.use('/history', historyRoutes);
router.use('/settings', settingsRoutes);

export default router;
