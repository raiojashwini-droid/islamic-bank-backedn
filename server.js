import { env } from './src/config/env.js';
import { disconnectPrisma, prisma } from './src/config/prisma.js';
import { createApp } from './src/app.js';
import { logger } from './src/utils/logger.js';

async function startServer() {
  const app = createApp();

  try {
    await prisma.$connect();
    logger.info('Connected to MySQL database via Prisma.');
  } catch (err) {
    logger.warn('Database connection check failed at startup; verify MySQL credentials and DATABASE_URL.', {
      error: err.message,
    });
  }

  const server = app.listen(env.PORT, () => {
    logger.info(`Islami Bank QR Verification API running on http://localhost:${env.PORT}`, {
      publicAppUrl: env.PUBLIC_APP_URL,
    });
    if (env.NODE_ENV === 'production' && /^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/i.test(env.PUBLIC_APP_URL)) {
      logger.warn('PUBLIC_APP_URL still points to localhost in production; generated QR URLs will fail on mobile devices.');
    }
  });

  const shutdown = async () => {
    server.close(async () => {
      await disconnectPrisma();
      process.exit(0);
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

startServer();
