import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import { env } from '../config/env.js';
import { ApiError } from '../utils/apiError.js';

fs.mkdirSync(env.STATEMENTS_STORAGE_DIR, { recursive: true });
fs.mkdirSync(env.LOGOS_STORAGE_DIR, { recursive: true });
fs.mkdirSync(env.TMP_STORAGE_DIR, { recursive: true });

function createPdfMulter(destinationDir) {
  const storage = multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, destinationDir),
    filename: (_req, _file, cb) => {
      cb(null, `${crypto.randomUUID()}.pdf`);
    },
  });

  return multer({
    storage,
    limits: { fileSize: env.MAX_PDF_BYTES },
    fileFilter: (_req, file, cb) => {
      const ext = path.extname(file.originalname || '').toLowerCase();
      const validMime = file.mimetype === 'application/pdf' || file.mimetype === 'application/x-pdf';
      if (!validMime && ext !== '.pdf') {
        return cb(new ApiError(400, 'Only PDF (.pdf) documents are allowed.'));
      }
      return cb(null, true);
    },
  });
}

export const uploadStatementPdf = createPdfMulter(env.STATEMENTS_STORAGE_DIR).single('pdf');
export const uploadTempComparisonPdf = createPdfMulter(env.TMP_STORAGE_DIR).single('pdf');

const logoStorage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, env.LOGOS_STORAGE_DIR),
  filename: (_req, file, cb) => {
    const extMap = {
      'image/png': '.png',
      'image/jpeg': '.jpg',
      'image/jpg': '.jpg',
      'image/webp': '.webp',
    };
    const ext = extMap[file.mimetype] || '.png';
    cb(null, `logo-${crypto.randomUUID()}${ext}`);
  },
});

export const uploadLogoImage = multer({
  storage: logoStorage,
  limits: { fileSize: 2 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowed = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'];
    if (!allowed.includes(file.mimetype)) {
      return cb(new ApiError(400, 'Logo must be a PNG, JPG, or WEBP image up to 2 MB.'));
    }
    return cb(null, true);
  },
}).single('logo');
