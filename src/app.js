import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import morgan from 'morgan';
import { env } from './config/env.js';
import { errorHandler } from './middleware/errorMiddleware.js';
import { apiRateLimiter } from './middleware/rateLimiter.js';
import apiRouter from './routes/index.js';

// Centralized list of allowed Frontend URLs (add as many frontend URLs here as needed)
const ALLOWED_FRONTEND_URLS = [
  'http://localhost:5173',
  'http://localhost:5174',
  'http://localhost:5175',
  'http://localhost:5176',
  'http://127.0.0.1:5173',
  'http://127.0.0.1:5174',
  'http://127.0.0.1:5175',
  'http://127.0.0.1:5176',
  'https://islamic-bank1.netlify.app'
];

const DEV_LOCAL_ORIGIN_PATTERN =
  /^http:\/\/(localhost|127\.0\.0\.1|192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}):(517\d|417\d)$/;

function normalizeOrigin(url) {
  return String(url || '').trim().replace(/\/+$/, '');
}

/**
 * Centralized CORS handler allowing all configured frontend URLs.
 */
export function createCentralizedCors(allowedUrls = ALLOWED_FRONTEND_URLS) {
  const allowedSet = new Set(allowedUrls.map(normalizeOrigin).filter(Boolean));

  return cors({
    origin(origin, callback) {
      if (!origin) {
        return callback(null, true);
      }

      const cleanOrigin = normalizeOrigin(origin);
      if (allowedSet.has(cleanOrigin)) {
        return callback(null, true);
      }

      if (env.NODE_ENV !== 'production' && DEV_LOCAL_ORIGIN_PATTERN.test(cleanOrigin)) {
        return callback(null, true);
      }

      return callback(null, false);
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    credentials: false,
    optionsSuccessStatus: 204,
  });
}

export function createApp() {
  const app = express();

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );

  app.use(createCentralizedCors());

  app.use(morgan('dev'));

  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true }));

  app.use('/api', apiRateLimiter, apiRouter);

  app.use('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  app.use(errorHandler);
  return app;
}
