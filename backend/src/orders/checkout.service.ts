import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomBytes } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser } from '../auth/types/auth.types';
import { Coordinates, DeliveryPricingService } from '../delivery/delivery-pricing.service';
import { CheckoutDto } from './dto/orders.dto';
import { PaymentsService } from './payments.service';

const DEFAULT_DELIVERY_FEE = 1000n; // FCFA — repli si géolocalisation indisponible

interface PreparedLine {
  listingId: string;
  variantId: string | null;
  title: string;
  unitPrice: bigint;
  quantity: number;
}

interface SellerGroup {
  sellerId: string;
  shopId: string | null;
  lines: PreparedLine[];
  subtotal: bigint;
}

@Injectable()
export class CheckoutService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly payments: PaymentsService,
    private readonly pricing: DeliveryPricingService,
  ) {}

  async checkout(user: AuthUser, dto: CheckoutDto) {
    const groups = await this.prepareGroups(dto);
    const deliveryFees = await this.computeDeliveryFees(dto, groups);
    const discount = await this.resolveDiscount(dto.promoCode, groups);

    const groupSubtotal = groups.reduce((s, g) => s + g.subtotal, 0n);
    const groupDelivery = [...deliveryFees.values()].reduce((s, f) => s + f, 0n);
    const groupTotal = groupSubtotal + groupDelivery - discount;

    const orderGroup = await this.prisma.$transaction(async (tx) => {
      const og = await tx.orderGroup.create({
        data: {
          buyerId: user.userId,
          status: 'pending',
          subtotal: groupSubtotal,
          deliveryFee: groupDelivery,
          discount,
          total: groupTotal,
        },
      });

      for (const g of groups) {
        const commissionRate = await this.commissionRate(tx, g.sellerId);
        const commission = (g.subtotal * BigInt(Math.round(commissionRate * 10000))) / 10000n;
        const sellerPayout = g.subtotal - commission;
        const orderDeliveryFee = deliveryFees.get(g.sellerId) ?? 0n;

        await tx.order.create({
          data: {
            orderGroupId: og.id,
            orderNumber: this.orderNumber(),
            buyerId: user.userId,
            sellerId: g.sellerId,
            shopId: g.shopId,
            status: 'pending_payment',
            deliveryMethod: dto.deliveryMethod,
            addressId: dto.addressId ?? null,
            subtotal: g.subtotal,
            deliveryFee: orderDeliveryFee,
            commission,
            sellerPayout,
            total: g.subtotal + orderDeliveryFee,
            items: {
              create: g.lines.map((l) => ({
                listingId: l.listingId,
                variantId: l.variantId,
                title: l.title,
                unitPrice: l.unitPrice,
                quantity: l.quantity,
              })),
            },
          },
        });
      }

      return og;
    });

    const payment = await this.payments.initiate(orderGroup, dto.paymentMethod);

    return {
      orderGroup: {
        id: orderGroup.id,
        subtotal: orderGroup.subtotal.toString(),
        deliveryFee: orderGroup.deliveryFee.toString(),
        discount: orderGroup.discount.toString(),
        total: orderGroup.total.toString(),
        sellerCount: groups.length,
      },
      payment,
    };
  }

  // ---------------------------------------------------------------------------
  // Préparation : validation + snapshot des prix + regroupement par vendeur
  // ---------------------------------------------------------------------------
  private async prepareGroups(dto: CheckoutDto): Promise<SellerGroup[]> {
    const listingIds = [...new Set(dto.items.map((i) => i.listingId))];
    const listings = await this.prisma.listing.findMany({
      where: { id: { in: listingIds } },
      include: { variants: true },
    });
    const byId = new Map(listings.map((l) => [l.id, l]));

    const groupsMap = new Map<string, SellerGroup>();

    for (const item of dto.items) {
      const listing = byId.get(item.listingId);
      if (!listing) throw new NotFoundException(`Annonce ${item.listingId} introuvable.`);
      if (listing.status !== 'active') {
        throw new BadRequestException(`L'annonce « ${listing.title} » n'est plus disponible.`);
      }

      let unitPrice = listing.price;
      let availableStock = listing.stock;
      if (item.variantId) {
        const variant = listing.variants.find((v) => v.id === item.variantId);
        if (!variant) throw new BadRequestException('Variante invalide.');
        unitPrice = variant.price;
        availableStock = variant.stock;
      }
      if (availableStock < item.quantity) {
        throw new BadRequestException(`Stock insuffisant pour « ${listing.title} ».`);
      }

      const key = listing.sellerId;
      if (!groupsMap.has(key)) {
        groupsMap.set(key, {
          sellerId: listing.sellerId,
          shopId: listing.shopId,
          lines: [],
          subtotal: 0n,
        });
      }
      const group = groupsMap.get(key)!;
      group.lines.push({
        listingId: listing.id,
        variantId: item.variantId ?? null,
        title: listing.title,
        unitPrice,
        quantity: item.quantity,
      });
      group.subtotal += unitPrice * BigInt(item.quantity);
    }

    return [...groupsMap.values()];
  }

  /** Frais de livraison dynamiques par vendeur (distance/zone via le module delivery). */
  private async computeDeliveryFees(
    dto: CheckoutDto,
    groups: SellerGroup[],
  ): Promise<Map<string, bigint>> {
    const fees = new Map<string, bigint>();
    const isPickup =
      dto.deliveryMethod === 'pickup_in_person' || dto.deliveryMethod === 'pickup_point';

    if (isPickup) {
      for (const g of groups) fees.set(g.sellerId, 0n);
      return fees;
    }

    const dropoff = dto.addressId
      ? await this.coords('addresses', dto.addressId)
      : null;

    for (const g of groups) {
      const pickup = await this.coords('listings', g.lines[0].listingId);
      // Repli sur le forfait si une coordonnée manque (annonce/adresse sans géoloc).
      const fee =
        pickup && dropoff
          ? await this.pricing.feeForRoute(pickup, dropoff, false)
          : DEFAULT_DELIVERY_FEE;
      fees.set(g.sellerId, fee);
    }
    return fees;
  }

  /** Lit les coordonnées d'une colonne `location` (geography, non exposée par Prisma). */
  private async coords(table: 'addresses' | 'listings', id: string): Promise<Coordinates | null> {
    const rows = await this.prisma.$queryRawUnsafe<{ lat: number | null; lng: number | null }[]>(
      `SELECT ST_Y(location::geometry) AS lat, ST_X(location::geometry) AS lng
       FROM ${table} WHERE id = $1::uuid`,
      id,
    );
    return rows[0]?.lat != null ? { lat: rows[0].lat, lng: rows[0].lng! } : null;
  }

  /** Taux de commission selon le plan d'abonnement actif du vendeur (Free par défaut). */
  private async commissionRate(tx: Prisma.TransactionClient, sellerId: string): Promise<number> {
    const sub = await tx.subscription.findFirst({
      where: { userId: sellerId, status: { in: ['active', 'trialing'] } },
      include: { plan: true },
      orderBy: { createdAt: 'desc' },
    });
    const plan =
      sub?.plan ?? (await tx.subscriptionPlan.findUnique({ where: { tier: 'free' } }));
    return plan ? Number(plan.commissionRate) : 0.05;
  }

  private async resolveDiscount(code: string | undefined, groups: SellerGroup[]): Promise<bigint> {
    if (!code) return 0n;
    const promo = await this.prisma.promoCode.findUnique({ where: { code } });
    const now = new Date();
    const valid =
      promo &&
      promo.isActive &&
      (!promo.startsAt || promo.startsAt <= now) &&
      (!promo.endsAt || promo.endsAt >= now) &&
      (!promo.maxUses || promo.usedCount < promo.maxUses);
    if (!valid || !promo) return 0n;

    const subtotal = groups.reduce((s, g) => s + g.subtotal, 0n);
    if (subtotal < promo.minOrder) return 0n;

    const discount =
      promo.discountType === 'percent'
        ? (subtotal * BigInt(promo.discountValue)) / 100n
        : BigInt(promo.discountValue);
    return discount > subtotal ? subtotal : discount;
  }

  private orderNumber(): string {
    return `ARS-${Date.now().toString(36).toUpperCase()}-${randomBytes(2).toString('hex').toUpperCase()}`;
  }
}
