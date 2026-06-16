import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { WalletService } from '../wallet/wallet.service';

type Tx = Prisma.TransactionClient;

/**
 * Séquestre (protection acheteur). Le paiement est bloqué à la commande, puis :
 *  - libéré vers le vendeur (net = subtotal - commission) après réception ;
 *  - remboursé à l'acheteur (sur son wallet ARSODE) en cas d'annulation/litige.
 * Toutes les opérations sont atomiques (un seul $transaction).
 */
@Injectable()
export class EscrowService {
  private readonly logger = new Logger(EscrowService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly wallet: WalletService,
  ) {}

  /** Crée le séquestre à la confirmation du paiement (idempotent). */
  async hold(tx: Tx, orderId: string, amount: bigint): Promise<void> {
    const existing = await tx.escrowHold.findUnique({ where: { orderId } });
    if (existing) return;
    await tx.escrowHold.create({ data: { orderId, amount, status: 'held' } });
  }

  /** Libère le séquestre vers le vendeur et complète la commande. */
  async release(orderId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const escrow = await tx.escrowHold.findUnique({
        where: { orderId },
        include: { order: true },
      });
      if (!escrow || escrow.status !== 'held') return;

      await this.wallet.credit(tx, escrow.order.sellerId, escrow.order.sellerPayout, 'sale', {
        orderId,
        reference: escrow.order.orderNumber,
      });
      await tx.escrowHold.update({
        where: { orderId },
        data: { status: 'released', releasedAt: new Date() },
      });
      await tx.order.update({
        where: { id: orderId },
        data: { status: 'completed', completedAt: new Date() },
      });
      // Statistiques vendeur.
      await tx.sellerProfile
        .update({ where: { userId: escrow.order.sellerId }, data: { salesCount: { increment: 1 } } })
        .catch(() => undefined);
    });
    this.logger.log(`Séquestre libéré pour la commande ${orderId}`);
  }

  /** Rembourse l'acheteur (wallet) et restitue le stock. */
  async refund(orderId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const escrow = await tx.escrowHold.findUnique({
        where: { orderId },
        include: { order: { include: { items: true } } },
      });
      if (!escrow || (escrow.status !== 'held' && escrow.status !== 'disputed')) return;

      await this.wallet.credit(tx, escrow.order.buyerId, escrow.order.total, 'refund', {
        orderId,
        reference: escrow.order.orderNumber,
      });
      await tx.escrowHold.update({
        where: { orderId },
        data: { status: 'refunded', refundedAt: new Date() },
      });
      await tx.order.update({
        where: { id: orderId },
        data: { status: 'refunded' },
      });
      // Restitution du stock.
      for (const item of escrow.order.items) {
        if (item.variantId) {
          await tx.listingVariant.update({
            where: { id: item.variantId },
            data: { stock: { increment: item.quantity } },
          });
        }
        await tx.listing.update({
          where: { id: item.listingId },
          data: { stock: { increment: item.quantity }, status: 'active', soldAt: null },
        });
      }
    });
    this.logger.log(`Séquestre remboursé pour la commande ${orderId}`);
  }
}
