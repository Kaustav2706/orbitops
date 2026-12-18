import { PaymentStatus } from '@prisma/client';
import { prisma } from '../config/database.js';
import { stellarConfig } from '../config/stellar.config.js';
import { verifyPaymentSettlement } from '../modules/payments/payments.service.js';
import { stellarGateway } from '../modules/stellar/stellar.client.js';
import type { StellarGateway } from '../modules/stellar/stellar.types.js';
import { logger } from '../utils/logger.js';

export class PaymentConfirmationWorker {
  private timer: NodeJS.Timeout | null = null;
  private isTickRunning = false;
  private readonly attemptsByPaymentId = new Map<string, number>();

  constructor(private readonly gateway: StellarGateway = stellarGateway) {}

  public start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      void this.runOnce();
    }, stellarConfig.confirmPollIntervalMs);
    this.timer.unref();
    logger.info(
      { intervalMs: stellarConfig.confirmPollIntervalMs },
      'Stellar payment confirmation worker started',
    );
  }

  public stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
      logger.info('Stellar payment confirmation worker stopped');
    }
  }

  public async runOnce(): Promise<{ processed: number; confirmed: number; errors: number }> {
    if (this.isTickRunning) {
      return { processed: 0, confirmed: 0, errors: 0 };
    }
    this.isTickRunning = true;

    let processed = 0;
    let confirmed = 0;
    let errors = 0;

    try {
      const pendingPayments = await prisma.payment.findMany({
        where: {
          status: {
            in: [PaymentStatus.SUBMITTED, PaymentStatus.RECONCILIATION_REQUIRED],
          },
        },
        orderBy: { updatedAt: 'asc' },
        take: 25,
        select: {
          id: true,
          workspaceId: true,
          status: true,
        },
      });

      const activeIds = new Set(pendingPayments.map((p) => p.id));
      for (const trackedId of this.attemptsByPaymentId.keys()) {
        if (!activeIds.has(trackedId)) {
          this.attemptsByPaymentId.delete(trackedId);
        }
      }

      for (const item of pendingPayments) {
        const attempts = this.attemptsByPaymentId.get(item.id) ?? 0;
        if (attempts >= stellarConfig.confirmMaxAttempts) {
          continue;
        }
        this.attemptsByPaymentId.set(item.id, attempts + 1);
        processed += 1;

        try {
          const result = await verifyPaymentSettlement(
            item.workspaceId,
            item.id,
            null,
            this.gateway,
          );
          if (result.verification.verified) {
            confirmed += 1;
            this.attemptsByPaymentId.delete(item.id);
          } else if (
            result.payment.status === PaymentStatus.FAILED ||
            result.payment.status === PaymentStatus.EXPIRED
          ) {
            this.attemptsByPaymentId.delete(item.id);
          }
        } catch (err) {
          errors += 1;
          logger.warn(
            { err, paymentId: item.id, attempt: attempts + 1 },
            'Payment confirmation worker poll error; will retry with bounded attempts',
          );
        }
      }
    } finally {
      this.isTickRunning = false;
    }

    return { processed, confirmed, errors };
  }
}

export const paymentConfirmationWorker = new PaymentConfirmationWorker();
