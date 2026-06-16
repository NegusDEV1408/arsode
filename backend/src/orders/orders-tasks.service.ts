import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { OnEvent } from '@nestjs/event-emitter';
import { PrismaService } from '../prisma/prisma.service';
import { EscrowService } from './escrow.service';
import { OrdersService } from './orders.service';

const DISPUTE_RESOLVE_HOURS = 72;

/**
 * Tâches planifiées du cycle de paiement :
 *  - libération automatique du séquestre passé le délai de contestation (48h) ;
 *  - remboursement automatique d'un litige non résolu (72h).
 * En production, déléguer ces opérations à une file BullMQ pour la scalabilité.
 */
@Injectable()
export class OrdersTasksService {
  private readonly logger = new Logger(OrdersTasksService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly escrow: EscrowService,
    private readonly orders: OrdersService,
  ) {}

  /** Remise confirmée par le livreur → commande « livrée » + ouverture de la fenêtre de contestation. */
  @OnEvent('delivery.delivered')
  async onDeliveryDelivered(payload: { orderId: string }): Promise<void> {
    await this.orders.markDeliveredInternal(payload.orderId).catch((e) =>
      this.logger.error(`Passage en livré échoué (${payload.orderId}) : ${e.message}`),
    );
  }

  @Cron(CronExpression.EVERY_10_MINUTES)
  async autoReleaseEscrows(): Promise<void> {
    const due = await this.prisma.escrowHold.findMany({
      where: {
        status: 'held',
        disputeDeadline: { lt: new Date() },
        order: { status: 'delivered' },
      },
      select: { orderId: true },
      take: 100,
    });
    for (const e of due) {
      await this.escrow.release(e.orderId).catch((err) =>
        this.logger.error(`Libération auto échouée (${e.orderId}) : ${err.message}`),
      );
    }
    if (due.length) this.logger.log(`${due.length} séquestre(s) libéré(s) automatiquement.`);
  }

  @Cron(CronExpression.EVERY_HOUR)
  async autoRefundStaleDisputes(): Promise<void> {
    const threshold = new Date(Date.now() - DISPUTE_RESOLVE_HOURS * 3_600_000);
    const stale = await this.prisma.escrowHold.findMany({
      where: { status: 'disputed', updatedAt: { lt: threshold } },
      select: { orderId: true },
      take: 100,
    });
    for (const e of stale) {
      await this.escrow.refund(e.orderId).catch((err) =>
        this.logger.error(`Remboursement auto échoué (${e.orderId}) : ${err.message}`),
      );
    }
    if (stale.length) this.logger.log(`${stale.length} litige(s) remboursé(s) automatiquement.`);
  }
}
