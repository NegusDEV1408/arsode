import { ForbiddenException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser } from '../auth/types/auth.types';

interface Job {
  id: string;
  order_number: string;
  fee: bigint;
  is_express: boolean;
  pickup_distance_m: number | null;
}

@Injectable()
export class CouriersService {
  constructor(private readonly prisma: PrismaService) {}

  private assertCourier(user: AuthUser): void {
    if (!user.isCourier) throw new ForbiddenException('Réservé aux livreurs partenaires.');
  }

  async setAvailability(user: AuthUser, available: boolean) {
    this.assertCourier(user);
    await this.prisma.courierProfile.update({
      where: { userId: user.userId },
      data: { isAvailable: available },
    });
    return { available };
  }

  async updateLocation(user: AuthUser, lat: number, lng: number) {
    this.assertCourier(user);
    await this.prisma.$executeRaw`
      UPDATE courier_profiles
      SET current_location = ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326)::geography, updated_at = now()
      WHERE user_id = ${user.userId}::uuid
    `;
    return { success: true };
  }

  /** Job-board : livraisons en attente proches du livreur (modèle coursier indépendant). */
  async availableJobs(user: AuthUser, lat: number, lng: number, radiusKm: number) {
    this.assertCourier(user);
    const radiusM = radiusKm * 1000;
    const jobs = await this.prisma.$queryRaw<Job[]>(Prisma.sql`
      SELECT d.id, o.order_number, d.fee, d.is_express,
        ST_Distance(d.pickup_location, ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326)::geography) AS pickup_distance_m
      FROM deliveries d
      JOIN orders o ON o.id = d.order_id
      WHERE d.status = 'pending' AND d.pickup_location IS NOT NULL
        AND ST_DWithin(d.pickup_location, ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326)::geography, ${radiusM})
      ORDER BY pickup_distance_m ASC
      LIMIT 20
    `);
    return jobs.map((j) => ({
      id: j.id,
      orderNumber: j.order_number,
      fee: j.fee.toString(),
      isExpress: j.is_express,
      pickupDistanceKm:
        j.pickup_distance_m === null ? null : Math.round((j.pickup_distance_m / 1000) * 10) / 10,
    }));
  }

  async myDeliveries(user: AuthUser) {
    this.assertCourier(user);
    return this.prisma.delivery.findMany({
      where: {
        courierId: user.userId,
        status: { in: ['assigned', 'collecting', 'in_transit'] },
      },
      orderBy: { assignedAt: 'desc' },
      include: { order: { select: { orderNumber: true, addressId: true } } },
    });
  }
}
