import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ListingStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser } from '../auth/types/auth.types';
import { CreateListingDto, UpdateListingDto } from './dto/listings.dto';

@Injectable()
export class ListingsService {
  constructor(private readonly prisma: PrismaService) {}

  // ---------------------------------------------------------------------------
  // Création
  // ---------------------------------------------------------------------------
  async create(user: AuthUser, dto: CreateListingDto) {
    if (user.accountType === 'buyer') {
      throw new ForbiddenException(
        'Activez un profil vendeur pour publier une annonce.',
      );
    }

    // Boutique pro : vérifier la propriété.
    if (dto.shopId) {
      const shop = await this.prisma.shop.findUnique({ where: { id: dto.shopId } });
      if (!shop || shop.ownerId !== user.userId) {
        throw new ForbiddenException('Boutique invalide.');
      }
    }

    const category = await this.prisma.category.findUnique({
      where: { id: dto.categoryId },
    });
    if (!category) throw new NotFoundException('Catégorie introuvable.');

    // Si publication immédiate, vérifier la limite du plan.
    if (dto.publish) {
      await this.assertCanPublish(user.userId);
    }

    const now = new Date();
    const publishFields = dto.publish
      ? {
          status: ListingStatus.active,
          publishedAt: now,
          expiresAt: new Date(now.getTime() + dto.durationDays * 86_400_000),
        }
      : { status: ListingStatus.draft };

    const listing = await this.prisma.listing.create({
      data: {
        sellerId: user.userId,
        shopId: dto.shopId ?? null,
        categoryId: dto.categoryId,
        title: dto.title,
        description: dto.description ?? null,
        price: BigInt(dto.price),
        priceType: dto.priceType,
        isFree: dto.isFree,
        exchangeAllowed: dto.exchangeAllowed,
        condition: dto.condition,
        stock: dto.stock,
        city: dto.city ?? null,
        district: dto.district ?? null,
        allowsDelivery: dto.allowsDelivery,
        allowsPickup: dto.allowsPickup,
        ...publishFields,
        images: dto.images?.length
          ? {
              create: dto.images.map((img, i) => ({
                url: img.url,
                blurhash: img.blurhash ?? null,
                position: i,
              })),
            }
          : undefined,
        variants: dto.variants?.length
          ? {
              create: dto.variants.map((v) => ({
                sku: v.sku ?? null,
                attributes: v.attributes,
                price: BigInt(v.price),
                stock: v.stock,
              })),
            }
          : undefined,
      },
    });

    if (dto.lat !== undefined && dto.lng !== undefined) {
      await this.setLocation(listing.id, dto.lat, dto.lng);
    }

    return this.findOne(listing.id, { incrementView: false });
  }

  // ---------------------------------------------------------------------------
  // Détail
  // ---------------------------------------------------------------------------
  async findOne(id: string, opts: { incrementView?: boolean; viewerId?: string } = {}) {
    const listing = await this.prisma.listing.findUnique({
      where: { id },
      include: {
        images: { orderBy: { position: 'asc' } },
        variants: true,
        category: { select: { id: true, name: true, slug: true } },
        shop: { select: { id: true, name: true, slug: true, logoUrl: true, isVerified: true } },
        seller: {
          select: {
            id: true,
            accountType: true,
            profile: { select: { displayName: true, avatarUrl: true, handle: true, city: true } },
            sellerProfile: {
              select: { ratingAvg: true, ratingCount: true, salesCount: true, identityVerified: true, trustScore: true },
            },
          },
        },
      },
    });
    if (!listing) throw new NotFoundException('Annonce introuvable.');

    // Coordonnées (colonne geography non exposée par Prisma → lecture SQL).
    const coords = await this.prisma.$queryRaw<{ lat: number | null; lng: number | null }[]>(
      Prisma.sql`SELECT ST_Y(location::geometry) AS lat, ST_X(location::geometry) AS lng
                 FROM listings WHERE id = ${id}::uuid`,
    );

    if (opts.incrementView && opts.viewerId !== listing.sellerId) {
      // Incrément non bloquant.
      void this.prisma.listing
        .update({ where: { id }, data: { viewCount: { increment: 1 } } })
        .catch(() => undefined);
    }

    return {
      ...listing,
      price: listing.price.toString(),
      variants: listing.variants.map((v) => ({ ...v, price: v.price.toString() })),
      location: coords[0]?.lat != null ? { lat: coords[0].lat, lng: coords[0].lng } : null,
    };
  }

  // ---------------------------------------------------------------------------
  // Mes annonces
  // ---------------------------------------------------------------------------
  myListings(user: AuthUser, status?: ListingStatus) {
    return this.prisma.listing.findMany({
      where: { sellerId: user.userId, ...(status ? { status } : {}) },
      orderBy: { createdAt: 'desc' },
      include: {
        images: { orderBy: { position: 'asc' }, take: 1 },
        category: { select: { name: true } },
      },
    });
  }

  // ---------------------------------------------------------------------------
  // Mise à jour
  // ---------------------------------------------------------------------------
  async update(id: string, user: AuthUser, dto: UpdateListingDto) {
    await this.assertOwner(id, user.userId);

    const data: Prisma.ListingUpdateInput = {};
    if (dto.title !== undefined) data.title = dto.title;
    if (dto.description !== undefined) data.description = dto.description;
    if (dto.categoryId !== undefined) data.category = { connect: { id: dto.categoryId } };
    if (dto.price !== undefined) data.price = BigInt(dto.price);
    if (dto.priceType !== undefined) data.priceType = dto.priceType;
    if (dto.isFree !== undefined) data.isFree = dto.isFree;
    if (dto.exchangeAllowed !== undefined) data.exchangeAllowed = dto.exchangeAllowed;
    if (dto.condition !== undefined) data.condition = dto.condition;
    if (dto.stock !== undefined) data.stock = dto.stock;
    if (dto.city !== undefined) data.city = dto.city;
    if (dto.district !== undefined) data.district = dto.district;
    if (dto.allowsDelivery !== undefined) data.allowsDelivery = dto.allowsDelivery;
    if (dto.allowsPickup !== undefined) data.allowsPickup = dto.allowsPickup;

    // Remplacement des images si fournies.
    if (dto.images) {
      await this.prisma.listingImage.deleteMany({ where: { listingId: id } });
      if (dto.images.length) {
        await this.prisma.listingImage.createMany({
          data: dto.images.map((img, i) => ({
            listingId: id,
            url: img.url,
            blurhash: img.blurhash ?? null,
            position: i,
          })),
        });
      }
    }

    await this.prisma.listing.update({ where: { id }, data });

    if (dto.lat !== undefined && dto.lng !== undefined) {
      await this.setLocation(id, dto.lat, dto.lng);
    }

    return this.findOne(id, { incrementView: false });
  }

  // ---------------------------------------------------------------------------
  // Publication / dépublication / suppression
  // ---------------------------------------------------------------------------
  async publish(id: string, user: AuthUser, durationDays: number) {
    const listing = await this.assertOwner(id, user.userId);
    if (listing.status === 'sold') {
      throw new ForbiddenException('Annonce déjà vendue.');
    }
    await this.assertCanPublish(user.userId);
    const now = new Date();
    await this.prisma.listing.update({
      where: { id },
      data: {
        status: ListingStatus.active,
        publishedAt: now,
        expiresAt: new Date(now.getTime() + durationDays * 86_400_000),
      },
    });
    return this.findOne(id, { incrementView: false });
  }

  async unpublish(id: string, user: AuthUser) {
    await this.assertOwner(id, user.userId);
    await this.prisma.listing.update({
      where: { id },
      data: { status: ListingStatus.draft },
    });
    return { success: true };
  }

  async remove(id: string, user: AuthUser) {
    await this.assertOwner(id, user.userId);
    // Archivage (soft) : les commandes référencent l'annonce (FK RESTRICT).
    await this.prisma.listing.update({
      where: { id },
      data: { status: ListingStatus.archived },
    });
    return { success: true };
  }

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------
  private async assertOwner(id: string, userId: string) {
    const listing = await this.prisma.listing.findUnique({ where: { id } });
    if (!listing) throw new NotFoundException('Annonce introuvable.');
    if (listing.sellerId !== userId) {
      throw new ForbiddenException("Vous n'êtes pas le propriétaire de cette annonce.");
    }
    return listing;
  }

  private async setLocation(id: string, lat: number, lng: number): Promise<void> {
    await this.prisma.$executeRaw`
      UPDATE listings
      SET location = ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326)::geography
      WHERE id = ${id}::uuid
    `;
  }

  /** Vérifie que le vendeur n'a pas atteint la limite d'annonces actives de son plan. */
  private async assertCanPublish(userId: string): Promise<void> {
    const subscription = await this.prisma.subscription.findFirst({
      where: { userId, status: { in: ['active', 'trialing'] } },
      include: { plan: true },
      orderBy: { createdAt: 'desc' },
    });

    const plan =
      subscription?.plan ??
      (await this.prisma.subscriptionPlan.findUnique({ where: { tier: 'free' } }));

    const limit = plan?.maxActiveListings ?? null;
    if (limit === null) return; // illimité

    const activeCount = await this.prisma.listing.count({
      where: { sellerId: userId, status: 'active' },
    });
    if (activeCount >= limit) {
      throw new ForbiddenException(
        `Limite atteinte : votre plan autorise ${limit} annonces actives. Passez à un plan supérieur ou désactivez une annonce.`,
      );
    }
  }
}
