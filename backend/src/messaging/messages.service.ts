import { Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Message, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser } from '../auth/types/auth.types';
import { ConversationsService } from './conversations.service';
import { MessageCryptoService } from './crypto/message-crypto.service';
import { ListMessagesDto, SendMessageDto } from './dto/messaging.dto';

@Injectable()
export class MessagesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly conversations: ConversationsService,
    private readonly crypto: MessageCryptoService,
    private readonly events: EventEmitter2,
  ) {}

  async send(conversationId: string, user: AuthUser, dto: SendMessageDto) {
    const conv = await this.conversations.access(conversationId, user.userId);
    const other = conv.buyerId === user.userId ? conv.sellerId : conv.buyerId;
    await this.conversations.assertNotBlocked(user.userId, other);

    const encryptedBody = dto.body ? this.crypto.encrypt(dto.body) : null;

    const message = await this.prisma.message.create({
      data: {
        conversationId,
        senderId: user.userId,
        type: dto.type,
        body: encryptedBody,
        attachmentUrl: dto.attachmentUrl ?? null,
        metadata: (dto.metadata as Prisma.InputJsonValue) ?? Prisma.JsonNull,
      },
    });
    await this.touch(conversationId);

    const payload = this.toDto(message, dto.body ?? null);
    this.events.emit('message.created', { conversationId, recipientId: other, message: payload });
    // Notification push (best-effort).
    await this.prisma.notification
      .create({
        data: {
          userId: other,
          type: 'new_message',
          title: 'Nouveau message',
          body: dto.type === 'text' ? (dto.body ?? '').slice(0, 120) : `[${dto.type}]`,
          data: { conversationId },
        },
      })
      .catch(() => undefined);

    return payload;
  }

  async list(conversationId: string, user: AuthUser, query: ListMessagesDto) {
    await this.conversations.access(conversationId, user.userId);
    const messages = await this.prisma.message.findMany({
      where: {
        conversationId,
        ...(query.before ? { createdAt: { lt: new Date(query.before) } } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: query.limit,
    });
    return {
      items: messages.map((m) => this.toDto(m, m.type === 'text' ? this.crypto.decrypt(m.body) : null)),
      hasMore: messages.length === query.limit,
    };
  }

  async markRead(conversationId: string, user: AuthUser) {
    await this.conversations.access(conversationId, user.userId);
    await this.prisma.message.updateMany({
      where: { conversationId, senderId: { not: user.userId }, readAt: null },
      data: { readAt: new Date() },
    });
    this.events.emit('message.read', { conversationId, readerId: user.userId });
    return { success: true };
  }

  /** Message système (offre acceptée/refusée…) — non chiffré, émis par l'acteur. */
  async createSystemMessage(
    conversationId: string,
    senderId: string,
    text: string,
  ): Promise<void> {
    const message = await this.prisma.message.create({
      data: { conversationId, senderId, type: 'system', body: text },
    });
    await this.touch(conversationId);
    this.events.emit('message.created', {
      conversationId,
      message: this.toDto(message, text),
    });
  }

  private touch(conversationId: string): Promise<unknown> {
    return this.prisma.conversation.update({
      where: { id: conversationId },
      data: { lastMessageAt: new Date() },
    });
  }

  private toDto(m: Message, plainBody: string | null) {
    return {
      id: m.id,
      conversationId: m.conversationId,
      senderId: m.senderId,
      type: m.type,
      body: plainBody,
      attachmentUrl: m.attachmentUrl,
      metadata: m.metadata,
      readAt: m.readAt,
      createdAt: m.createdAt,
    };
  }
}
