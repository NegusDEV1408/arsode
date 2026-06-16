import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Offer, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser } from '../auth/types/auth.types';
import { ConversationsService } from './conversations.service';
import { MessagesService } from './messages.service';

@Injectable()
export class OffersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly conversations: ConversationsService,
    private readonly messages: MessagesService,
    private readonly events: EventEmitter2,
  ) {}

  /** Faire une offre dans une conversation liée à une annonce. */
  async make(conversationId: string, user: AuthUser, amount: number) {
    const conv = await this.conversations.access(conversationId, user.userId);
    if (!conv.listingId) {
      throw new BadRequestException('Une offre doit porter sur une annonce.');
    }
    const other = conv.buyerId === user.userId ? conv.sellerId : conv.buyerId;
    await this.conversations.assertNotBlocked(user.userId, other);

    const offer = await this.prisma.offer.create({
      data: {
        conversationId,
        listingId: conv.listingId,
        fromUserId: user.userId,
        amount: BigInt(amount),
        status: 'pending',
      },
    });

    await this.emitOfferMessage(conversationId, user.userId, offer);
    this.events.emit('offer.created', { conversationId, recipientId: other, offer: this.dto(offer) });
    await this.notify(other, conversationId, `Nouvelle offre : ${amount} FCFA`);
    return this.dto(offer);
  }

  /** Répondre à une offre reçue : accepter / refuser / contre-offrer. */
  async respond(
    offerId: string,
    user: AuthUser,
    action: 'accept' | 'reject' | 'counter',
    counterAmount?: number,
  ) {
    const offer = await this.prisma.offer.findUnique({
      where: { id: offerId },
      include: { conversation: true },
    });
    if (!offer) throw new NotFoundException('Offre introuvable.');
    await this.conversations.access(offer.conversationId, user.userId);

    if (offer.fromUserId === user.userId) {
      throw new ForbiddenException('Vous ne pouvez pas répondre à votre propre offre.');
    }
    if (offer.status !== 'pending') {
      throw new ConflictException('Offre déjà traitée.');
    }

    if (action === 'accept') {
      const updated = await this.prisma.offer.update({
        where: { id: offerId },
        data: { status: 'accepted' },
      });
      await this.messages.createSystemMessage(
        offer.conversationId,
        user.userId,
        `Offre de ${offer.amount.toString()} FCFA acceptée. Vous pouvez finaliser l'achat à ce prix.`,
      );
      this.events.emit('offer.updated', { conversationId: offer.conversationId, offer: this.dto(updated) });
      return this.dto(updated);
    }

    if (action === 'reject') {
      const updated = await this.prisma.offer.update({
        where: { id: offerId },
        data: { status: 'rejected' },
      });
      await this.messages.createSystemMessage(
        offer.conversationId,
        user.userId,
        `Offre de ${offer.amount.toString()} FCFA refusée.`,
      );
      this.events.emit('offer.updated', { conversationId: offer.conversationId, offer: this.dto(updated) });
      return this.dto(updated);
    }

    // counter
    await this.prisma.offer.update({ where: { id: offerId }, data: { status: 'countered' } });
    const counter = await this.prisma.offer.create({
      data: {
        conversationId: offer.conversationId,
        listingId: offer.listingId,
        fromUserId: user.userId,
        amount: BigInt(counterAmount!),
        status: 'pending',
        parentOfferId: offer.id,
      },
    });
    await this.emitOfferMessage(offer.conversationId, user.userId, counter);
    this.events.emit('offer.updated', { conversationId: offer.conversationId, offer: this.dto(counter) });
    return this.dto(counter);
  }

  // ---------------------------------------------------------------------------
  private async emitOfferMessage(conversationId: string, senderId: string, offer: Offer) {
    const message = await this.prisma.message.create({
      data: {
        conversationId,
        senderId,
        type: 'offer',
        metadata: { offerId: offer.id, amount: offer.amount.toString(), status: offer.status },
      },
    });
    await this.prisma.conversation.update({
      where: { id: conversationId },
      data: { lastMessageAt: new Date() },
    });
    this.events.emit('message.created', {
      conversationId,
      message: {
        id: message.id,
        conversationId,
        senderId,
        type: 'offer',
        body: null,
        metadata: message.metadata,
        createdAt: message.createdAt,
      },
    });
  }

  private notify(userId: string, conversationId: string, body: string): Promise<unknown> {
    return this.prisma.notification
      .create({
        data: {
          userId,
          type: 'new_offer',
          title: 'Nouvelle offre',
          body,
          data: { conversationId } as Prisma.InputJsonValue,
        },
      })
      .catch(() => undefined);
  }

  private dto(offer: Offer) {
    return {
      id: offer.id,
      conversationId: offer.conversationId,
      listingId: offer.listingId,
      fromUserId: offer.fromUserId,
      amount: offer.amount.toString(),
      status: offer.status,
      parentOfferId: offer.parentOfferId,
      createdAt: offer.createdAt,
    };
  }
}
