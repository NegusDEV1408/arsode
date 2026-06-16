import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, ReportTargetType, UserStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { EscrowService } from '../orders/escrow.service';
import { AuthUser } from '../auth/types/auth.types';

const GMV_STATUSES = ['paid', 'confirmed', 'preparing', 'shipped', 'delivered', 'completed'] as const;

@Injectable()
export class AdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly escrow: EscrowService,
  ) {}

  // -------------------------------------------------------------------------
  // KPIs
  // -------------------------------------------------------------------------
  async stats() {
    const [users, activeListings, orders, pendingModeration, openReports, openDisputes] =
      await Promise.all([
        this.prisma.user.count({ where: { status: { not: 'deleted' } } }),
        this.prisma.listing.count({ where: { status: 'active' } }),
        this.prisma.order.count(),
        this.prisma.listing.count({ where: { status: 'pending_review' } }),
        this.prisma.report.count({ where: { status: 'open' } }),
        this.prisma.order.count({ where: { status: 'disputed' } }),
      ]);

    const gmv = await this.prisma.order.aggregate({
      _sum: { total: true },
      where: { status: { in: [...GMV_STATUSES] } },
    });
    const revenue = await this.prisma.order.aggregate({
      _sum: { commission: true },
      where: { status: 'completed' },
    });

    return {
      users,
      activeListings,
      orders,
      gmv: (gmv._sum.total ?? 0n).toString(),
      revenue: (revenue._sum.commission ?? 0n).toString(),
      pendingModeration,
      openReports,
      openDisputes,
    };
  }

  // -------------------------------------------------------------------------
  // Modération des annonces
  // -------------------------------------------------------------------------
  async moderationQueue() {
    const rows = await this.prisma.listing.findMany({
      where: { status: 'pending_review' },
      orderBy: { createdAt: 'asc' },
      take: 50,
      select: {
        id: true,
        title: true,
        price: true,
        city: true,
        createdAt: true,
        category: { select: { name: true } },
        seller: { select: { id: true, profile: { select: { displayName: true } } } },
        images: { select: { url: true }, take: 1, orderBy: { position: 'asc' } },
      },
    });
    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      price: r.price.toString(),
      city: r.city,
      createdAt: r.createdAt,
      category: r.category.name,
      seller: r.seller.profile?.displayName ?? '—',
      imageUrl: r.images[0]?.url ?? null,
    }));
  }

  async approveListing(mod: AuthUser, id: string) {
    const listing = await this.prisma.listing.findUnique({ where: { id } });
    if (!listing) throw new NotFoundException('Annonce introuvable.');
    const now = new Date();
    await this.prisma.listing.update({
      where: { id },
      data: {
        status: 'active',
        publishedAt: listing.publishedAt ?? now,
        expiresAt: listing.expiresAt ?? new Date(now.getTime() + 30 * 86_400_000),
      },
    });
    await this.log(mod, 'listing', id, 'approve');
    await this.notify(listing.sellerId, 'Annonce validée', `« ${listing.title} » est en ligne.`);
    return { success: true };
  }

  async rejectListing(mod: AuthUser, id: string, reason: string) {
    const listing = await this.prisma.listing.findUnique({ where: { id } });
    if (!listing) throw new NotFoundException('Annonce introuvable.');
    await this.prisma.listing.update({ where: { id }, data: { status: 'rejected' } });
    await this.log(mod, 'listing', id, 'reject', reason);
    await this.notify(listing.sellerId, 'Annonce refusée', reason);
    return { success: true };
  }

  // -------------------------------------------------------------------------
  // Signalements
  // -------------------------------------------------------------------------
  async reports() {
    return this.prisma.report.findMany({
      where: { status: 'open' },
      orderBy: { createdAt: 'asc' },
      take: 50,
      select: {
        id: true,
        targetType: true,
        targetId: true,
        reason: true,
        details: true,
        createdAt: true,
        reporter: { select: { id: true, profile: { select: { displayName: true } } } },
      },
    });
  }

  async resolveReport(mod: AuthUser, id: string, action: 'actioned' | 'dismissed', note?: string) {
    const report = await this.prisma.report.findUnique({ where: { id } });
    if (!report) throw new NotFoundException('Signalement introuvable.');
    await this.prisma.report.update({
      where: { id },
      data: { status: action, resolvedBy: mod.userId, resolvedAt: new Date() },
    });
    await this.log(mod, report.targetType, report.targetId, `report_${action}`, note);
    return { success: true };
  }

  // -------------------------------------------------------------------------
  // Utilisateurs
  // -------------------------------------------------------------------------
  async users(query: { status?: UserStatus; q?: string; limit: number }) {
    const where: Prisma.UserWhereInput = {};
    if (query.status) where.status = query.status;
    if (query.q) {
      where.OR = [
        { email: { contains: query.q, mode: 'insensitive' } },
        { phone: { contains: query.q } },
        { profile: { displayName: { contains: query.q, mode: 'insensitive' } } },
      ];
    }
    const rows = await this.prisma.user.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: query.limit,
      select: {
        id: true,
        email: true,
        phone: true,
        accountType: true,
        status: true,
        kycStatus: true,
        createdAt: true,
        profile: { select: { displayName: true } },
      },
    });
    return rows.map((u) => ({ ...u, displayName: u.profile?.displayName ?? null, profile: undefined }));
  }

  async setUserStatus(mod: AuthUser, id: string, status: UserStatus, reason?: string) {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) throw new NotFoundException('Utilisateur introuvable.');
    if (user.staffRole === 'admin') {
      throw new ConflictException('Impossible de modifier le statut d\'un administrateur.');
    }
    await this.prisma.user.update({ where: { id }, data: { status } });
    await this.log(mod, 'user', id, `status_${status}`, reason);
    return { success: true };
  }

  // -------------------------------------------------------------------------
  // Litiges
  // -------------------------------------------------------------------------
  async disputes() {
    const rows = await this.prisma.order.findMany({
      where: { status: 'disputed' },
      orderBy: { updatedAt: 'desc' },
      take: 50,
      select: {
        id: true,
        orderNumber: true,
        total: true,
        subtotal: true,
        createdAt: true,
        buyer: { select: { id: true, profile: { select: { displayName: true } } } },
        seller: { select: { id: true, profile: { select: { displayName: true } } } },
      },
    });
    return rows.map((o) => ({
      id: o.id,
      orderNumber: o.orderNumber,
      total: o.total.toString(),
      subtotal: o.subtotal.toString(),
      createdAt: o.createdAt,
      buyer: o.buyer.profile?.displayName ?? '—',
      seller: o.seller.profile?.displayName ?? '—',
    }));
  }

  async resolveDispute(
    mod: AuthUser,
    orderId: string,
    resolution: 'refund_buyer' | 'release_seller',
    note?: string,
  ) {
    const order = await this.prisma.order.findUnique({ where: { id: orderId } });
    if (!order) throw new NotFoundException('Commande introuvable.');
    if (order.status !== 'disputed') {
      throw new ConflictException('Cette commande n\'est pas en litige.');
    }
    if (resolution === 'refund_buyer') {
      await this.escrow.refund(orderId);
    } else {
      await this.escrow.release(orderId);
    }
    // Trace côté vendeur (l'enum de cibles ne couvre pas « order »).
    await this.log(mod, 'user', order.sellerId, `dispute_${resolution}`, note);
    return { success: true, resolution };
  }

  // -------------------------------------------------------------------------
  private log(
    mod: AuthUser,
    targetType: ReportTargetType,
    targetId: string,
    action: string,
    reason?: string,
  ) {
    return this.prisma.moderationAction.create({
      data: { moderatorId: mod.userId, targetType, targetId, action, reason: reason ?? null },
    });
  }

  private notify(userId: string, title: string, body: string) {
    return this.prisma.notification
      .create({ data: { userId, type: 'system', title, body } })
      .catch(() => undefined);
  }
}
