import {
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { DeliveryStatus, Prisma } from '@prisma/client';
import { randomInt } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser } from '../auth/types/auth.types';

interface OrderPaidEvent {
  orderId: string;
  deliveryMethod: string;
  buyerId: string;
}

@Injectable()
export class DeliveryService {
  private readonly logger = new Logger(DeliveryService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventEmitter2,
  ) {}

  // ---------------------------------------------------------------------------
  // Création automatique à la commande payée (déclenché par un événement)
  // ---------------------------------------------------------------------------
  @OnEvent('order.paid')
  async onOrderPaid(payload: OrderPaidEvent): Promise<void> {
    if (payload.deliveryMethod === 'pickup_in_person') return; // remise en main propre
    await this.createForOrder(payload.orderId).catch((e) =>
      this.logger.error(`Création livraison échouée (${payload.orderId}) : ${e.message}`),
    );
  }

  async createForOrder(orderId: string): Promise<void> {
    const existing = await this.prisma.delivery.findUnique({ where: { orderId } });
    if (existing) return;

    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: { items: { take: 1 } },
    });
    if (!order) return;

    const code = randomInt(0, 10000).toString().padStart(4, '0');
    await this.prisma.delivery.create({
      data: {
        orderId,
        status: 'pending',
        fee: order.deliveryFee,
        confirmationCode: code,
      },
    });

    // Renseigne les points de collecte (annonce) et de dépôt (adresse) en SQL (geography).
    const listingId = order.items[0]?.listingId;
    if (listingId) {
      await this.prisma.$executeRaw`
        UPDATE deliveries d
        SET pickup_location = l.location
        FROM listings l
        WHERE d.order_id = ${orderId}::uuid AND l.id = ${listingId}::uuid AND l.location IS NOT NULL
      `;
    }
    if (order.addressId) {
      await this.prisma.$executeRaw`
        UPDATE deliveries d
        SET dropoff_location = a.location
        FROM addresses a
        WHERE d.order_id = ${orderId}::uuid AND a.id = ${order.addressId}::uuid AND a.location IS NOT NULL
      `;
    }

    await this.addTracking(orderId, 'pending', null, 'Commande en attente de prise en charge.');
    this.logger.log(`Livraison créée pour la commande ${order.orderNumber} (code remise: ****)`);
  }

  // ---------------------------------------------------------------------------
  // Consultation (tracking)
  // ---------------------------------------------------------------------------
  async getByOrder(orderId: string, user: AuthUser) {
    const delivery = await this.prisma.delivery.findUnique({
      where: { orderId },
      include: {
        order: { select: { buyerId: true, sellerId: true, orderNumber: true } },
        trackingEvents: { orderBy: { createdAt: 'asc' } },
      },
    });
    if (!delivery) throw new NotFoundException('Livraison introuvable.');

    const isParty =
      delivery.order.buyerId === user.userId ||
      delivery.order.sellerId === user.userId ||
      delivery.courierId === user.userId;
    if (!isParty) throw new ForbiddenException();

    const courierPos = delivery.courierId
      ? await this.readPoint('courier_profiles', 'current_location', 'user_id', delivery.courierId)
      : null;

    // Le code de remise n'est visible que par l'acheteur (à donner au livreur).
    const showCode = delivery.order.buyerId === user.userId;
    return {
      id: delivery.id,
      orderId: delivery.orderId,
      orderNumber: delivery.order.orderNumber,
      status: delivery.status,
      fee: delivery.fee.toString(),
      isExpress: delivery.isExpress,
      confirmationCode: showCode ? delivery.confirmationCode : null,
      courierId: delivery.courierId,
      courierLocation: courierPos,
      trackingEvents: delivery.trackingEvents.map((t) => ({
        status: t.status,
        note: t.note,
        createdAt: t.createdAt,
      })),
    };
  }

  // ---------------------------------------------------------------------------
  // Cycle livreur
  // ---------------------------------------------------------------------------
  async accept(deliveryId: string, courier: AuthUser) {
    this.assertCourier(courier);
    const delivery = await this.load(deliveryId);
    if (delivery.status !== 'pending') {
      throw new ForbiddenException('Cette livraison a déjà été prise en charge.');
    }
    await this.prisma.delivery.update({
      where: { id: deliveryId },
      data: { courierId: courier.userId, status: 'assigned', assignedAt: new Date() },
    });
    await this.addTracking(delivery.orderId, 'assigned', null, 'Livreur assigné.');
    this.emitStatus(deliveryId, 'assigned');
    await this.notifyBuyer(delivery.orderId, 'Un livreur a pris en charge votre commande.');
    return this.getByOrder(delivery.orderId, courier);
  }

  collect(deliveryId: string, courier: AuthUser) {
    return this.courierTransition(deliveryId, courier, ['assigned'], 'collecting', 'Colis récupéré.');
  }

  transit(deliveryId: string, courier: AuthUser) {
    return this.courierTransition(deliveryId, courier, ['collecting'], 'in_transit', 'En route vers le client.');
  }

  async updateLocation(deliveryId: string, courier: AuthUser, lat: number, lng: number) {
    const delivery = await this.assertAssignedCourier(deliveryId, courier);
    await this.prisma.$executeRaw`
      UPDATE courier_profiles
      SET current_location = ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326)::geography, updated_at = now()
      WHERE user_id = ${courier.userId}::uuid
    `;
    this.events.emit('delivery.location', { deliveryId, orderId: delivery.orderId, lat, lng });
    return { success: true };
  }

  /** Remise du colis : le livreur saisit le code à 4 chiffres fourni par l'acheteur. */
  async confirmDelivery(deliveryId: string, courier: AuthUser, code: string) {
    const delivery = await this.assertAssignedCourier(deliveryId, courier);
    if (!['collecting', 'in_transit', 'assigned'].includes(delivery.status)) {
      throw new ForbiddenException('Transition non autorisée.');
    }
    if (delivery.confirmationCode !== code) {
      throw new ForbiddenException('Code de confirmation incorrect.');
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.delivery.update({
        where: { id: deliveryId },
        data: { status: 'delivered', deliveredAt: new Date() },
      });
      await tx.courierProfile
        .update({ where: { userId: courier.userId }, data: { deliveriesCount: { increment: 1 } } })
        .catch(() => undefined);
    });
    await this.addTracking(delivery.orderId, 'delivered', null, 'Colis remis au client.');
    this.emitStatus(deliveryId, 'delivered');
    // La commande passe à « livré » et la fenêtre de contestation s'ouvre (module orders).
    this.events.emit('delivery.delivered', { orderId: delivery.orderId });
    return { success: true };
  }

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------
  private async courierTransition(
    deliveryId: string,
    courier: AuthUser,
    from: DeliveryStatus[],
    to: DeliveryStatus,
    note: string,
  ) {
    const delivery = await this.assertAssignedCourier(deliveryId, courier);
    if (!from.includes(delivery.status)) {
      throw new ForbiddenException('Transition non autorisée.');
    }
    await this.prisma.delivery.update({ where: { id: deliveryId }, data: { status: to } });
    await this.addTracking(delivery.orderId, to, null, note);
    this.emitStatus(deliveryId, to);
    return this.getByOrder(delivery.orderId, courier);
  }

  private async load(deliveryId: string) {
    const delivery = await this.prisma.delivery.findUnique({ where: { id: deliveryId } });
    if (!delivery) throw new NotFoundException('Livraison introuvable.');
    return delivery;
  }

  private async assertAssignedCourier(deliveryId: string, courier: AuthUser) {
    this.assertCourier(courier);
    const delivery = await this.load(deliveryId);
    if (delivery.courierId !== courier.userId) {
      throw new ForbiddenException("Vous n'êtes pas le livreur assigné.");
    }
    return delivery;
  }

  private assertCourier(user: AuthUser): void {
    if (!user.isCourier) {
      throw new ForbiddenException('Réservé aux livreurs partenaires.');
    }
  }

  private async addTracking(
    orderId: string,
    status: DeliveryStatus,
    location: { lat: number; lng: number } | null,
    note?: string,
  ): Promise<void> {
    const delivery = await this.prisma.delivery.findUnique({ where: { orderId } });
    if (!delivery) return;
    const event = await this.prisma.deliveryTrackingEvent.create({
      data: { deliveryId: delivery.id, status, note: note ?? null },
    });
    if (location) {
      await this.prisma.$executeRaw`
        UPDATE delivery_tracking_events
        SET location = ST_SetSRID(ST_MakePoint(${location.lng}, ${location.lat}), 4326)::geography
        WHERE id = ${event.id}::uuid
      `;
    }
  }

  private emitStatus(deliveryId: string, status: DeliveryStatus): void {
    this.events.emit('delivery.status', { deliveryId, status });
  }

  private async notifyBuyer(orderId: string, body: string): Promise<void> {
    const order = await this.prisma.order.findUnique({ where: { id: orderId } });
    if (!order) return;
    await this.prisma.notification
      .create({
        data: {
          userId: order.buyerId,
          type: 'order_status',
          title: 'Suivi de livraison',
          body,
          data: { orderId } as Prisma.InputJsonValue,
        },
      })
      .catch(() => undefined);
  }

  private async readPoint(
    table: string,
    column: string,
    keyCol: string,
    keyVal: string,
  ): Promise<{ lat: number; lng: number } | null> {
    const rows = await this.prisma.$queryRawUnsafe<{ lat: number | null; lng: number | null }[]>(
      `SELECT ST_Y(${column}::geometry) AS lat, ST_X(${column}::geometry) AS lng
       FROM ${table} WHERE ${keyCol} = $1::uuid`,
      keyVal,
    );
    return rows[0]?.lat != null ? { lat: rows[0].lat, lng: rows[0].lng! } : null;
  }
}
