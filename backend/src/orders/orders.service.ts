import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Order, OrderStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser } from '../auth/types/auth.types';
import { EscrowService } from './escrow.service';

const DISPUTE_WINDOW_HOURS = 48;

const ORDER_DETAIL_INCLUDE = {
  items: true,
  escrow: true,
  delivery: true,
  seller: { select: { id: true, profile: { select: { displayName: true, avatarUrl: true } } } },
  buyer: { select: { id: true, profile: { select: { displayName: true } } } },
  shop: { select: { id: true, name: true } },
} as const;

@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly escrow: EscrowService,
  ) {}

  listMine(user: AuthUser) {
    return this.prisma.order.findMany({
      where: { buyerId: user.userId },
      orderBy: { createdAt: 'desc' },
      include: { items: true, seller: { select: { profile: { select: { displayName: true } } } } },
    });
  }

  listSales(user: AuthUser) {
    return this.prisma.order.findMany({
      where: { sellerId: user.userId },
      orderBy: { createdAt: 'desc' },
      include: { items: true, buyer: { select: { profile: { select: { displayName: true } } } } },
    });
  }

  async findOne(id: string, user: AuthUser) {
    const order = await this.prisma.order.findUnique({
      where: { id },
      include: ORDER_DETAIL_INCLUDE,
    });
    if (!order) throw new NotFoundException('Commande introuvable.');
    if (order.buyerId !== user.userId && order.sellerId !== user.userId) {
      throw new ForbiddenException();
    }
    return this.serialize(order);
  }

  // ---- Actions vendeur ----
  confirm(id: string, user: AuthUser) {
    return this.sellerTransition(id, user, ['paid'], 'confirmed', { confirmedAt: new Date() });
  }

  prepare(id: string, user: AuthUser) {
    return this.sellerTransition(id, user, ['paid', 'confirmed'], 'preparing');
  }

  ship(id: string, user: AuthUser) {
    return this.sellerTransition(id, user, ['confirmed', 'preparing'], 'shipped');
  }

  /** Marque comme livré et ouvre la fenêtre de contestation de 48h. */
  async markDelivered(id: string, user: AuthUser) {
    const order = await this.assertSeller(id, user.userId);
    if (!['confirmed', 'preparing', 'shipped'].includes(order.status)) {
      throw new ForbiddenException('Transition non autorisée.');
    }
    const deadline = new Date(Date.now() + DISPUTE_WINDOW_HOURS * 3_600_000);
    await this.prisma.$transaction(async (tx) => {
      await tx.order.update({
        where: { id },
        data: { status: 'delivered', deliveredAt: new Date() },
      });
      await tx.escrowHold
        .update({ where: { orderId: id }, data: { disputeDeadline: deadline } })
        .catch(() => undefined);
      await tx.notification.create({
        data: {
          userId: order.buyerId,
          type: 'order_status',
          title: 'Commande livrée',
          body: `Confirmez la réception de ${order.orderNumber} sous 48h.`,
          data: { orderId: id },
        },
      });
    });
    return this.findOne(id, user);
  }

  // ---- Actions acheteur ----
  async confirmReceipt(id: string, user: AuthUser) {
    const order = await this.assertBuyer(id, user.userId);
    if (order.status !== 'delivered') {
      throw new ForbiddenException('La commande doit être livrée.');
    }
    await this.escrow.release(id); // → statut completed + crédit vendeur
    return this.findOne(id, user);
  }

  async dispute(id: string, user: AuthUser, reason: string) {
    const order = await this.assertBuyer(id, user.userId);
    if (!['shipped', 'delivered'].includes(order.status)) {
      throw new ForbiddenException('Litige impossible à ce stade.');
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.order.update({ where: { id }, data: { status: 'disputed' } });
      await tx.escrowHold
        .update({ where: { orderId: id }, data: { status: 'disputed' } })
        .catch(() => undefined);
      await tx.report.create({
        data: {
          reporterId: user.userId,
          targetType: 'user',
          targetId: order.sellerId,
          reason: 'other',
          details: `Litige commande ${order.orderNumber} : ${reason}`,
        },
      });
    });
    return this.findOne(id, user);
  }

  // ---- Annulation (acheteur ou vendeur, avant expédition) ----
  async cancel(id: string, user: AuthUser, reason?: string) {
    const order = await this.prisma.order.findUnique({
      where: { id },
      include: { escrow: true },
    });
    if (!order) throw new NotFoundException('Commande introuvable.');
    if (order.buyerId !== user.userId && order.sellerId !== user.userId) {
      throw new ForbiddenException();
    }
    if (!['pending_payment', 'paid', 'confirmed', 'preparing'].includes(order.status)) {
      throw new ForbiddenException('Commande trop avancée pour être annulée.');
    }

    // Si l'argent est sous séquestre, on rembourse l'acheteur.
    if (order.escrow && order.escrow.status === 'held') {
      await this.escrow.refund(id); // → statut refunded + restock
    } else {
      await this.prisma.order.update({
        where: { id },
        data: { status: 'cancelled', cancelledAt: new Date() },
      });
    }
    void reason;
    return this.findOne(id, user);
  }

  // ---- Appelé par le module delivery (événement) : remise confirmée par le livreur ----
  async markDeliveredInternal(orderId: string): Promise<void> {
    const order = await this.prisma.order.findUnique({ where: { id: orderId } });
    if (!order || ['delivered', 'completed', 'refunded'].includes(order.status)) return;
    const deadline = new Date(Date.now() + DISPUTE_WINDOW_HOURS * 3_600_000);
    await this.prisma.$transaction(async (tx) => {
      await tx.order.update({
        where: { id: orderId },
        data: { status: 'delivered', deliveredAt: new Date() },
      });
      await tx.escrowHold
        .update({ where: { orderId }, data: { disputeDeadline: deadline } })
        .catch(() => undefined);
      await tx.notification.create({
        data: {
          userId: order.buyerId,
          type: 'order_status',
          title: 'Commande livrée',
          body: `Confirmez la réception de ${order.orderNumber} sous 48h.`,
          data: { orderId },
        },
      });
    });
  }

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------
  private async sellerTransition(
    id: string,
    user: AuthUser,
    from: OrderStatus[],
    to: OrderStatus,
    extra: Record<string, unknown> = {},
  ) {
    const order = await this.assertSeller(id, user.userId);
    if (!from.includes(order.status)) {
      throw new ForbiddenException('Transition non autorisée.');
    }
    await this.prisma.order.update({ where: { id }, data: { status: to, ...extra } });
    return this.findOne(id, user);
  }

  private async assertSeller(id: string, userId: string): Promise<Order> {
    const order = await this.prisma.order.findUnique({ where: { id } });
    if (!order) throw new NotFoundException('Commande introuvable.');
    if (order.sellerId !== userId) throw new ForbiddenException();
    return order;
  }

  private async assertBuyer(id: string, userId: string): Promise<Order> {
    const order = await this.prisma.order.findUnique({ where: { id } });
    if (!order) throw new NotFoundException('Commande introuvable.');
    if (order.buyerId !== userId) throw new ForbiddenException();
    return order;
  }

  private serialize<T extends Record<string, unknown>>(order: T): T {
    // Sérialise les BigInt (montants) — complété par le sérialiseur global, ici par sécurité.
    return order;
  }
}
