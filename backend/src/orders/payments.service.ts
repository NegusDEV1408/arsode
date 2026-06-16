import {
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { OrderGroup, PaymentMethod, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { WalletService } from '../wallet/wallet.service';
import { EscrowService } from './escrow.service';
import {
  PAYMENT_PROVIDER,
  PaymentProvider,
} from './payment/payment-provider.interface';

export interface PaymentInitResult {
  paymentId: string;
  method: PaymentMethod;
  status: 'pending' | 'succeeded';
  paymentUrl?: string;
}

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly wallet: WalletService,
    private readonly escrow: EscrowService,
    private readonly events: EventEmitter2,
    @Inject(PAYMENT_PROVIDER) private readonly provider: PaymentProvider,
  ) {}

  // ---------------------------------------------------------------------------
  // Initiation selon la méthode
  // ---------------------------------------------------------------------------
  async initiate(group: OrderGroup, method: PaymentMethod): Promise<PaymentInitResult> {
    const payment = await this.prisma.payment.create({
      data: {
        orderGroupId: group.id,
        payerId: group.buyerId,
        method,
        amount: group.total,
        status: 'pending',
      },
    });

    // Paiement par portefeuille interne : débit immédiat + exécution.
    if (method === 'wallet') {
      await this.prisma.$transaction(async (tx) => {
        await this.wallet.debit(tx, group.buyerId, group.total, 'subscription', {
          reference: `payment:${payment.id}`,
        });
        await tx.payment.update({
          where: { id: payment.id },
          data: { status: 'succeeded', provider: 'wallet', paidAt: new Date() },
        });
      });
      await this.fulfill(group.id);
      return { paymentId: payment.id, method, status: 'succeeded' };
    }

    // Paiement à la livraison : pas de paiement en ligne, commandes confirmées.
    if (method === 'cash_on_delivery') {
      await this.confirmCashOnDelivery(group.id, payment.id);
      return { paymentId: payment.id, method, status: 'pending' };
    }

    // Mobile Money / carte via l'agrégateur.
    const buyer = await this.prisma.user.findUnique({
      where: { id: group.buyerId },
      include: { profile: { select: { displayName: true } } },
    });
    const init = await this.provider.initiate({
      transactionId: payment.id,
      amount: Number(group.total),
      method,
      description: `Commande ARSODE ${group.id.slice(0, 8)}`,
      customer: {
        name: buyer?.profile?.displayName ?? undefined,
        phone: buyer?.phone ?? undefined,
        email: buyer?.email ?? undefined,
      },
    });
    await this.prisma.payment.update({
      where: { id: payment.id },
      data: { provider: this.provider.name, providerRef: init.providerRef },
    });
    return { paymentId: payment.id, method, status: 'pending', paymentUrl: init.paymentUrl };
  }

  // ---------------------------------------------------------------------------
  // Webhook (vérifié à la source) — idempotent
  // ---------------------------------------------------------------------------
  async handleWebhook(transactionId: string): Promise<{ status: string }> {
    const payment = await this.prisma.payment.findUnique({ where: { id: transactionId } });
    if (!payment) throw new NotFoundException('Paiement inconnu.');
    if (payment.status === 'succeeded') return { status: 'already_processed' };

    const remote = await this.provider.checkStatus(transactionId);
    if (remote === 'succeeded') {
      await this.prisma.payment.update({
        where: { id: payment.id },
        data: { status: 'succeeded', paidAt: new Date() },
      });
      await this.fulfill(payment.orderGroupId);
      return { status: 'succeeded' };
    }
    if (remote === 'failed') {
      await this.prisma.payment.update({
        where: { id: payment.id },
        data: { status: 'failed' },
      });
      return { status: 'failed' };
    }
    return { status: 'pending' };
  }

  async getStatus(paymentId: string, userId: string) {
    const payment = await this.prisma.payment.findUnique({ where: { id: paymentId } });
    if (!payment || payment.payerId !== userId) throw new NotFoundException();
    return { id: payment.id, status: payment.status, method: payment.method };
  }

  // ---------------------------------------------------------------------------
  // Exécution de la commande après paiement réussi (idempotent)
  // ---------------------------------------------------------------------------
  private async fulfill(orderGroupId: string): Promise<void> {
    const paidOrders: { orderId: string; deliveryMethod: string; buyerId: string }[] = [];

    await this.prisma.$transaction(async (tx) => {
      const group = await tx.orderGroup.findUnique({
        where: { id: orderGroupId },
        include: { orders: { include: { items: true } } },
      });
      if (!group || group.status === 'paid' || group.status === 'completed') return;

      await tx.orderGroup.update({ where: { id: group.id }, data: { status: 'paid' } });

      for (const order of group.orders) {
        await tx.order.update({ where: { id: order.id }, data: { status: 'paid' } });
        await this.escrow.hold(tx, order.id, order.subtotal);
        await this.applyStock(tx, order.items);
        await tx.notification.create({
          data: {
            userId: order.sellerId,
            type: 'order_status',
            title: 'Nouvelle commande payée',
            body: `Commande ${order.orderNumber} à préparer.`,
            data: { orderId: order.id } as Prisma.InputJsonValue,
          },
        });
        paidOrders.push({
          orderId: order.id,
          deliveryMethod: order.deliveryMethod,
          buyerId: order.buyerId,
        });
      }
    });

    // Après commit : déclenche la création des livraisons (module delivery).
    for (const o of paidOrders) {
      this.events.emit('order.paid', o);
    }
    if (paidOrders.length) {
      this.logger.log(`Commande exécutée pour l'order_group ${orderGroupId}`);
    }
  }

  private async confirmCashOnDelivery(orderGroupId: string, paymentId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const group = await tx.orderGroup.findUnique({
        where: { id: orderGroupId },
        include: { orders: { include: { items: true } } },
      });
      if (!group) return;
      await tx.orderGroup.update({ where: { id: group.id }, data: { status: 'paid' } });
      await tx.payment.update({ where: { id: paymentId }, data: { provider: 'cod' } });
      for (const order of group.orders) {
        await tx.order.update({
          where: { id: order.id },
          data: { status: 'confirmed', confirmedAt: new Date() },
        });
        await this.applyStock(tx, order.items);
      }
    });
  }

  private async applyStock(
    tx: Prisma.TransactionClient,
    items: { listingId: string; variantId: string | null; quantity: number }[],
  ): Promise<void> {
    for (const item of items) {
      if (item.variantId) {
        await tx.listingVariant.update({
          where: { id: item.variantId },
          data: { stock: { decrement: item.quantity } },
        });
      }
      const listing = await tx.listing.update({
        where: { id: item.listingId },
        data: { stock: { decrement: item.quantity } },
      });
      if (listing.stock <= 0) {
        await tx.listing.update({
          where: { id: item.listingId },
          data: { status: 'sold', soldAt: new Date() },
        });
      }
    }
  }
}
