import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser } from '../auth/types/auth.types';
import { CreateAddressDto, UpdateAddressDto } from './dto/address.dto';

interface Coords {
  id: string;
  lat: number | null;
  lng: number | null;
}

@Injectable()
export class AddressesService {
  constructor(private readonly prisma: PrismaService) {}

  async list(user: AuthUser) {
    const rows = await this.prisma.address.findMany({
      where: { userId: user.userId },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }],
    });
    const coords = await this.coordsFor(rows.map((r) => r.id));
    return rows.map((r) => this.withCoords(r, coords));
  }

  async get(user: AuthUser, id: string) {
    const row = await this.prisma.address.findFirst({ where: { id, userId: user.userId } });
    if (!row) throw new NotFoundException('Adresse introuvable.');
    const coords = await this.coordsFor([id]);
    return this.withCoords(row, coords);
  }

  async create(user: AuthUser, dto: CreateAddressDto) {
    const count = await this.prisma.address.count({ where: { userId: user.userId } });
    const makeDefault = dto.isDefault || count === 0; // 1re adresse = par défaut

    const id = await this.prisma.$transaction(async (tx) => {
      if (makeDefault) {
        await tx.address.updateMany({ where: { userId: user.userId }, data: { isDefault: false } });
      }
      const created = await tx.address.create({
        data: {
          userId: user.userId,
          label: dto.label ?? 'Domicile',
          recipient: dto.recipient,
          phone: dto.phone,
          city: dto.city,
          district: dto.district ?? null,
          details: dto.details ?? null,
          isDefault: makeDefault,
        },
      });
      if (dto.lat != null && dto.lng != null) {
        await this.setLocation(tx, created.id, dto.lat, dto.lng);
      }
      return created.id;
    });

    return this.get(user, id);
  }

  async update(user: AuthUser, id: string, dto: UpdateAddressDto) {
    await this.assertOwner(user, id);

    await this.prisma.$transaction(async (tx) => {
      if (dto.isDefault) {
        await tx.address.updateMany({ where: { userId: user.userId }, data: { isDefault: false } });
      }
      await tx.address.update({
        where: { id },
        data: {
          label: dto.label,
          recipient: dto.recipient,
          phone: dto.phone,
          city: dto.city,
          district: dto.district,
          details: dto.details,
          isDefault: dto.isDefault,
        },
      });
      if (dto.lat != null && dto.lng != null) {
        await this.setLocation(tx, id, dto.lat, dto.lng);
      }
    });

    return this.get(user, id);
  }

  async setDefault(user: AuthUser, id: string) {
    await this.assertOwner(user, id);
    await this.prisma.$transaction([
      this.prisma.address.updateMany({ where: { userId: user.userId }, data: { isDefault: false } }),
      this.prisma.address.update({ where: { id }, data: { isDefault: true } }),
    ]);
    return this.get(user, id);
  }

  async remove(user: AuthUser, id: string) {
    await this.assertOwner(user, id);
    const used = await this.prisma.order.count({ where: { addressId: id } });
    if (used > 0) {
      throw new ConflictException('Adresse rattachée à des commandes : suppression impossible.');
    }
    await this.prisma.address.delete({ where: { id } });
    return { success: true };
  }

  // -------------------------------------------------------------------------
  private async assertOwner(user: AuthUser, id: string): Promise<void> {
    const exists = await this.prisma.address.findFirst({
      where: { id, userId: user.userId },
      select: { id: true },
    });
    if (!exists) throw new NotFoundException('Adresse introuvable.');
  }

  private setLocation(tx: Prisma.TransactionClient, id: string, lat: number, lng: number) {
    return tx.$executeRaw`
      UPDATE addresses
      SET location = ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326)::geography
      WHERE id = ${id}::uuid
    `;
  }

  private async coordsFor(ids: string[]): Promise<Map<string, { lat: number; lng: number }>> {
    const map = new Map<string, { lat: number; lng: number }>();
    if (ids.length === 0) return map;
    const rows = await this.prisma.$queryRaw<Coords[]>(Prisma.sql`
      SELECT id, ST_Y(location::geometry) AS lat, ST_X(location::geometry) AS lng
      FROM addresses
      WHERE id IN (${Prisma.join(ids)})
    `);
    for (const r of rows) {
      if (r.lat != null && r.lng != null) map.set(r.id, { lat: r.lat, lng: r.lng });
    }
    return map;
  }

  private withCoords(
    row: { id: string } & Record<string, unknown>,
    coords: Map<string, { lat: number; lng: number }>,
  ) {
    return { ...row, location: coords.get(row.id) ?? null };
  }
}
