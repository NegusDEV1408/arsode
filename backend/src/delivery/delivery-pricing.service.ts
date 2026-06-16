import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

const DEFAULT_BASE_FEE = 500; // FCFA
const DEFAULT_PER_KM = 150; // FCFA / km
const EXPRESS_MULTIPLIER = 1.7;
const MOTO_SPEED_KMH = 18; // vitesse moyenne moto en ville
const HANDLING_MINUTES = 15;

export interface Coordinates {
  lat: number;
  lng: number;
}

export interface DeliveryQuote {
  distanceKm: number;
  fee: number; // FCFA, arrondi au multiple de 5 supérieur
  etaMinutes: number;
  express: boolean;
  zone: string | null;
}

/**
 * Tarification dynamique : prix = base de zone + (prix/km × distance), majoré
 * pour l'express. La zone est déterminée par le point de livraison (PostGIS
 * ST_Contains sur les polygones de delivery_zones) ; à défaut, tarif par défaut.
 */
@Injectable()
export class DeliveryPricingService {
  constructor(private readonly prisma: PrismaService) {}

  async quote(pickup: Coordinates, dropoff: Coordinates, express = false): Promise<DeliveryQuote> {
    const distanceKm = this.haversineKm(pickup, dropoff);
    const zone = await this.zoneFor(dropoff);

    const base = zone ? Number(zone.base_fee) : DEFAULT_BASE_FEE;
    const perKm = zone ? Number(zone.per_km_fee) : DEFAULT_PER_KM;

    let fee = base + perKm * distanceKm;
    if (express) fee *= EXPRESS_MULTIPLIER;
    fee = Math.ceil(fee / 5) * 5; // multiple de 5 (exigence CinetPay)

    const etaMinutes = Math.round(HANDLING_MINUTES + (distanceKm / MOTO_SPEED_KMH) * 60);

    return {
      distanceKm: Math.round(distanceKm * 10) / 10,
      fee,
      etaMinutes,
      express,
      zone: zone?.name ?? null,
    };
  }

  /** Tarif (BigInt) pour une route, avec repli si une coordonnée manque. */
  async feeForRoute(
    pickup: Coordinates | null,
    dropoff: Coordinates | null,
    express = false,
  ): Promise<bigint> {
    if (!pickup || !dropoff) {
      return BigInt(express ? Math.ceil((DEFAULT_BASE_FEE * EXPRESS_MULTIPLIER) / 5) * 5 : DEFAULT_BASE_FEE);
    }
    const q = await this.quote(pickup, dropoff, express);
    return BigInt(q.fee);
  }

  private async zoneFor(
    point: Coordinates,
  ): Promise<{ base_fee: bigint; per_km_fee: bigint; name: string } | null> {
    const rows = await this.prisma.$queryRaw<
      { base_fee: bigint; per_km_fee: bigint; name: string }[]
    >(Prisma.sql`
      SELECT base_fee, per_km_fee, name
      FROM delivery_zones
      WHERE is_active = true AND area IS NOT NULL
        AND ST_Contains(area::geometry, ST_SetSRID(ST_MakePoint(${point.lng}, ${point.lat}), 4326))
      LIMIT 1
    `);
    return rows[0] ?? null;
  }

  private haversineKm(a: Coordinates, b: Coordinates): number {
    const R = 6371;
    const toRad = (d: number) => (d * Math.PI) / 180;
    const dLat = toRad(b.lat - a.lat);
    const dLng = toRad(b.lng - a.lng);
    const lat1 = toRad(a.lat);
    const lat2 = toRad(b.lat);
    const h =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
    return R * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  }
}
