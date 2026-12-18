import { disconnectDatabase, prisma } from './config/database.js';
import { env } from './config/env.js';
import { stellarConfig } from './config/stellar.config.js';
import { createApp } from './app.js';
import { paymentConfirmationWorker } from './jobs/payment-confirmation.job.js';
import { logger } from './utils/logger.js';

async function startServer(): Promise<void> {
  await prisma.$connect();
  logger.info('Connected to PostgreSQL via Prisma');

  const app = createApp();
  if (stellarConfig.confirmationWorkerEnabled) {
    paymentConfirmationWorker.start();
  }

  const server = app.listen(env.PORT, () => {
    logger.info({ port: env.PORT, env: env.NODE_ENV }, 'OrbitOps backend listening');
  });
  server.requestTimeout = 60_000;
  server.keepAliveTimeout = 65_000;

  let isShuttingDown = false;
  const shutdown = (signal: string): void => {
    if (isShuttingDown) return;
    isShuttingDown = true;
    logger.info({ signal }, 'Shutting down server gracefully');
    paymentConfirmationWorker.stop();

    const forceTimer = setTimeout(() => {
      logger.error('Forced server shutdown after timeout');
      process.exit(1);
    }, 10_000);
    forceTimer.unref();

    server.close(() => {
      void disconnectDatabase()
        .then(() => {
          clearTimeout(forceTimer);
          logger.info('Database disconnected; shutdown complete');
          process.exit(0);
        })
        .catch((err: unknown) => {
          clearTimeout(forceTimer);
          logger.error({ err }, 'Error disconnecting database during shutdown');
          process.exit(1);
        });
    });
  };

  process.on('SIGINT', () => {
    shutdown('SIGINT');
  });
  process.on('SIGTERM', () => {
    shutdown('SIGTERM');
  });
}

void startServer().catch((err: unknown) => {
  logger.fatal({ err }, 'Failed to start OrbitOps backend');
  process.exit(1);
});
