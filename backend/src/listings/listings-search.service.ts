import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { SearchListingsDto } from './dto/listings.dto';

interface SearchRow {
  id: string;
  title: string;
  price: bigint;
  price_type: string;
  condition: string;
  city: string | null;
  view_count: number;
  favorite_count: number;
  allows_delivery: boolean;
  allows_pickup: boolean;
  published_at: Date | null;
  image_url: string | null;
  distance_m: number | null;
  is_boosted: boolean;
  seller_id: string;
  seller_name: string | null;
  seller_rating: string | null; // numeric → string
  seller_verified: boolean | null;
  shop_id: string | null;
  shop_name: string | null;
}

export interface SearchResultItem {
  id: string;
  title: string;
  price: string; // FCFA (BigInt sérialisé)
  priceType: string;
  condition: string;
  city: string | null;
  viewCount: number;
  favoriteCount: number;
  allowsDelivery: boolean;
  allowsPickup: boolean;
  publishedAt: Date | null;
  imageUrl: string | null;
  distanceKm: number | null;
  isBoosted: boolean;
  seller: {
    id: string;
    displayName: string | null;
    ratingAvg: number | null;
    verified: boolean;
  };
  shop: { id: string; name: string } | null;
}

@Injectable()
export class ListingsSearchService {
  constructor(private readonly prisma: PrismaService) {}

  async search(dto: SearchListingsDto): Promise<{
    items: SearchResultItem[];
    page: number;
    limit: number;
    total: number;
    hasMore: boolean;
  }> {
    const where = this.buildWhere(dto);
    const hasGeo = dto.lat !== undefined && dto.lng !== undefined;

    // Expression de distance réutilisée pour le SELECT et le tri.
    const distanceSql = hasGeo
      ? Prisma.sql`ST_Distance(l.location, ST_SetSRID(ST_MakePoint(${dto.lng}, ${dto.lat}), 4326)::geography)`
      : Prisma.sql`NULL`;

    const orderBy = this.buildOrderBy(dto, hasGeo);
    const offset = (dto.page - 1) * dto.limit;

    const rows = await this.prisma.$queryRaw<SearchRow[]>(Prisma.sql`
      SELECT
        l.id, l.title, l.price, l.price_type, l.condition, l.city,
        l.view_count, l.favorite_count, l.allows_delivery, l.allows_pickup,
        l.published_at,
        img.url                              AS image_url,
        ${distanceSql}                       AS distance_m,
        (b.id IS NOT NULL)                   AS is_boosted,
        l.seller_id,
        up.display_name                      AS seller_name,
        sp.rating_avg                        AS seller_rating,
        COALESCE(sp.identity_verified, false) AS seller_verified,
        sh.id                                AS shop_id,
        sh.name                              AS shop_name
      FROM listings l
      JOIN users u            ON u.id = l.seller_id
      LEFT JOIN user_profiles up   ON up.user_id = l.seller_id
      LEFT JOIN seller_profiles sp ON sp.user_id = l.seller_id
      LEFT JOIN shops sh           ON sh.id = l.shop_id
      LEFT JOIN LATERAL (
        SELECT url FROM listing_images li
        WHERE li.listing_id = l.id ORDER BY li.position ASC LIMIT 1
      ) img ON true
      LEFT JOIN LATERAL (
        SELECT bo.id FROM boosts bo
        WHERE bo.listing_id = l.id AND bo.status = 'active'
          AND (bo.ends_at IS NULL OR bo.ends_at > now()) LIMIT 1
      ) b ON true
      WHERE ${where}
      ORDER BY ${orderBy}
      LIMIT ${dto.limit} OFFSET ${offset}
    `);

    const totalRow = await this.prisma.$queryRaw<{ count: bigint }[]>(Prisma.sql`
      SELECT count(*) AS count
      FROM listings l
      LEFT JOIN seller_profiles sp ON sp.user_id = l.seller_id
      LEFT JOIN shops sh           ON sh.id = l.shop_id
      WHERE ${where}
    `);
    const total = Number(totalRow[0]?.count ?? 0);

    const items = rows.map((r) => this.mapRow(r));
    return {
      items,
      page: dto.page,
      limit: dto.limit,
      total,
      hasMore: dto.page * dto.limit < total,
    };
  }

  private buildWhere(dto: SearchListingsDto): Prisma.Sql {
    const parts: Prisma.Sql[] = [Prisma.sql`l.status = 'active'`];

    if (dto.categoryId) {
      // Inclut la catégorie et toutes ses sous-catégories (CTE récursive).
      parts.push(Prisma.sql`l.category_id IN (
        WITH RECURSIVE cat AS (
          SELECT id FROM categories WHERE id = ${dto.categoryId}::uuid
          UNION ALL
          SELECT c.id FROM categories c JOIN cat ON c.parent_id = cat.id
        )
        SELECT id FROM cat
      )`);
    }
    if (dto.priceMin !== undefined) parts.push(Prisma.sql`l.price >= ${dto.priceMin}`);
    if (dto.priceMax !== undefined) parts.push(Prisma.sql`l.price <= ${dto.priceMax}`);
    if (dto.condition && dto.condition.length) {
      parts.push(Prisma.sql`l.condition = ANY(${dto.condition}::listing_condition[])`);
    }
    if (dto.sellerType === 'individual') parts.push(Prisma.sql`l.shop_id IS NULL`);
    if (dto.sellerType === 'pro') parts.push(Prisma.sql`l.shop_id IS NOT NULL`);
    if (dto.sellerType === 'verified') {
      parts.push(
        Prisma.sql`(COALESCE(sp.identity_verified, false) = true OR COALESCE(sh.is_verified, false) = true)`,
      );
    }
    if (dto.delivery === true) parts.push(Prisma.sql`l.allows_delivery = true`);
    if (dto.pickup === true) parts.push(Prisma.sql`l.allows_pickup = true`);
    if (dto.city) parts.push(Prisma.sql`l.city ILIKE ${dto.city}`);
    if (dto.q) parts.push(Prisma.sql`l.title ILIKE ${'%' + dto.q + '%'}`);

    if (dto.lat !== undefined && dto.lng !== undefined) {
      const radiusM = (dto.radiusKm ?? 10) * 1000;
      parts.push(Prisma.sql`l.location IS NOT NULL AND ST_DWithin(
        l.location,
        ST_SetSRID(ST_MakePoint(${dto.lng}, ${dto.lat}), 4326)::geography,
        ${radiusM}
      )`);
    }

    return Prisma.join(parts, ' AND ');
  }

  private buildOrderBy(dto: SearchListingsDto, hasGeo: boolean): Prisma.Sql {
    // Les annonces boostées remontent toujours en tête (monétisation).
    const boosted = Prisma.sql`(b.id IS NOT NULL) DESC`;
    let main: Prisma.Sql;
    switch (dto.sort) {
      case 'price_asc':
        main = Prisma.sql`l.price ASC`;
        break;
      case 'price_desc':
        main = Prisma.sql`l.price DESC`;
        break;
      case 'recent':
        main = Prisma.sql`l.published_at DESC NULLS LAST`;
        break;
      case 'popular':
        main = Prisma.sql`l.view_count DESC`;
        break;
      case 'rating':
        main = Prisma.sql`sp.rating_avg DESC NULLS LAST`;
        break;
      case 'relevance':
      default:
        if (dto.q) {
          main = Prisma.sql`similarity(l.title, ${dto.q}) DESC`;
        } else if (hasGeo) {
          main = Prisma.sql`distance_m ASC`;
        } else {
          main = Prisma.sql`l.published_at DESC NULLS LAST`;
        }
        break;
    }
    return Prisma.join([boosted, main], ', ');
  }

  private mapRow(r: SearchRow): SearchResultItem {
    return {
      id: r.id,
      title: r.title,
      price: r.price.toString(),
      priceType: r.price_type,
      condition: r.condition,
      city: r.city,
      viewCount: r.view_count,
      favoriteCount: r.favorite_count,
      allowsDelivery: r.allows_delivery,
      allowsPickup: r.allows_pickup,
      publishedAt: r.published_at,
      imageUrl: r.image_url,
      distanceKm: r.distance_m === null ? null : Math.round((r.distance_m / 1000) * 10) / 10,
      isBoosted: r.is_boosted,
      seller: {
        id: r.seller_id,
        displayName: r.seller_name,
        ratingAvg: r.seller_rating === null ? null : Number(r.seller_rating),
        verified: r.seller_verified ?? false,
      },
      shop: r.shop_id ? { id: r.shop_id, name: r.shop_name ?? '' } : null,
    };
  }
}
