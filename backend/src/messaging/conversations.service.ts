import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Conversation } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser } from '../auth/types/auth.types';
import { CreateConversationDto } from './dto/messaging.dto';
import { MessageCryptoService } from './crypto/message-crypto.service';

@Injectable()
export class ConversationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: MessageCryptoService,
  ) {}

  /** Crée ou récupère la conversation (acheteur courant ↔ vendeur), liée à une annonce ou non. */
  async createOrGet(user: AuthUser, dto: CreateConversationDto): Promise<Conversation> {
    let sellerId = dto.sellerId ?? null;
    let listingId = dto.listingId ?? null;

    if (listingId) {
      const listing = await this.prisma.listing.findUnique({ where: { id: listingId } });
      if (!listing) throw new NotFoundException('Annonce introuvable.');
      sellerId = listing.sellerId;
    }
    if (!sellerId) throw new NotFoundException('Destinataire introuvable.');
    if (sellerId === user.userId) {
      throw new ForbiddenException('Impossible de démarrer une conversation avec soi-même.');
    }

    await this.assertNotBlocked(user.userId, sellerId);

    const existing = await this.prisma.conversation.findFirst({
      where: { buyerId: user.userId, sellerId, listingId },
    });
    if (existing) return existing;

    return this.prisma.conversation.create({
      data: { buyerId: user.userId, sellerId, listingId },
    });
  }

  /** Vérifie que l'utilisateur fait partie de la conversation et la renvoie. */
  async access(conversationId: string, userId: string): Promise<Conversation> {
    const conv = await this.prisma.conversation.findUnique({ where: { id: conversationId } });
    if (!conv) throw new NotFoundException('Conversation introuvable.');
    if (conv.buyerId !== userId && conv.sellerId !== userId) {
      throw new ForbiddenException();
    }
    return conv;
  }

  async list(user: AuthUser) {
    const convs = await this.prisma.conversation.findMany({
      where: { OR: [{ buyerId: user.userId }, { sellerId: user.userId }] },
      orderBy: { lastMessageAt: { sort: 'desc', nulls: 'last' } },
      include: {
        listing: { select: { id: true, title: true } },
        buyer: { select: { id: true, profile: { select: { displayName: true, avatarUrl: true } } } },
        seller: { select: { id: true, profile: { select: { displayName: true, avatarUrl: true } } } },
        messages: { orderBy: { createdAt: 'desc' }, take: 1 },
      },
    });

    return convs.map((c) => {
      const last = c.messages[0];
      const otherParty = c.buyerId === user.userId ? c.seller : c.buyer;
      return {
        id: c.id,
        listing: c.listing,
        otherParty: {
          id: otherParty.id,
          displayName: otherParty.profile?.displayName ?? null,
          avatarUrl: otherParty.profile?.avatarUrl ?? null,
        },
        lastMessage: last
          ? {
              type: last.type,
              preview:
                last.type === 'text' ? this.crypto.decrypt(last.body) : `[${last.type}]`,
              createdAt: last.createdAt,
              fromMe: last.senderId === user.userId,
            }
          : null,
        lastMessageAt: c.lastMessageAt,
      };
    });
  }

  async report(conversationId: string, user: AuthUser, reason: string, details?: string) {
    const conv = await this.access(conversationId, user.userId);
    const targetId = conv.buyerId === user.userId ? conv.sellerId : conv.buyerId;
    await this.prisma.report.create({
      data: {
        reporterId: user.userId,
        targetType: 'message',
        targetId: conversationId,
        reason: reason === 'fraud' || reason === 'spam' || reason === 'offensive' ? reason : 'other',
        details: details ? `Conversation avec ${targetId} : ${details}` : null,
      },
    });
    return { success: true };
  }

  async block(blockerId: string, blockedId: string) {
    if (blockerId === blockedId) throw new ForbiddenException();
    await this.prisma.block.upsert({
      where: { blockerId_blockedId: { blockerId, blockedId } },
      create: { blockerId, blockedId },
      update: {},
    });
    return { success: true };
  }

  async unblock(blockerId: string, blockedId: string) {
    await this.prisma.block
      .delete({ where: { blockerId_blockedId: { blockerId, blockedId } } })
      .catch(() => undefined);
    return { success: true };
  }

  async assertNotBlocked(a: string, b: string): Promise<void> {
    const block = await this.prisma.block.findFirst({
      where: {
        OR: [
          { blockerId: a, blockedId: b },
          { blockerId: b, blockedId: a },
        ],
      },
    });
    if (block) throw new ForbiddenException('Échange impossible (utilisateur bloqué).');
  }
}
