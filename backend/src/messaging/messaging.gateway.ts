import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OnEvent } from '@nestjs/event-emitter';
import { JwtService } from '@nestjs/jwt';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { ConversationsService } from './conversations.service';

const room = (conversationId: string) => `conv:${conversationId}`;

/**
 * Temps réel de la messagerie (Socket.io, namespace /ws).
 * - Authentification JWT à la connexion (handshake.auth.token).
 * - Les clients rejoignent les salons de leurs conversations (membership vérifiée).
 * - La diffusion se fait via les événements applicatifs (découplage des services).
 */
@WebSocketGateway({ namespace: '/ws', cors: { origin: true, credentials: true } })
export class MessagingGateway implements OnGatewayConnection {
  private readonly logger = new Logger(MessagingGateway.name);
  @WebSocketServer() server!: Server;

  constructor(
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly conversations: ConversationsService,
  ) {}

  handleConnection(client: Socket): void {
    const token =
      (client.handshake.auth?.token as string) ||
      (client.handshake.query?.token as string);
    try {
      const payload = this.jwt.verify(token, {
        secret: this.config.getOrThrow<string>('JWT_ACCESS_SECRET'),
      });
      client.data.userId = payload.sub;
    } catch {
      client.disconnect(true);
    }
  }

  @SubscribeMessage('conversation:join')
  async join(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { conversationId: string },
  ): Promise<{ joined: boolean }> {
    try {
      await this.conversations.access(data.conversationId, client.data.userId);
      await client.join(room(data.conversationId));
      return { joined: true };
    } catch {
      return { joined: false };
    }
  }

  @SubscribeMessage('conversation:leave')
  leave(@ConnectedSocket() client: Socket, @MessageBody() data: { conversationId: string }): void {
    void client.leave(room(data.conversationId));
  }

  @SubscribeMessage('typing')
  typing(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { conversationId: string; typing: boolean },
  ): void {
    client.to(room(data.conversationId)).emit('typing', {
      conversationId: data.conversationId,
      userId: client.data.userId,
      typing: data.typing,
    });
  }

  // ---- Diffusion des événements applicatifs ----
  @OnEvent('message.created')
  onMessageCreated(payload: { conversationId: string; message: unknown }): void {
    this.server.to(room(payload.conversationId)).emit('message:new', payload.message);
  }

  @OnEvent('message.read')
  onMessageRead(payload: { conversationId: string; readerId: string }): void {
    this.server.to(room(payload.conversationId)).emit('message:read', payload);
  }

  @OnEvent('offer.created')
  onOfferCreated(payload: { conversationId: string; offer: unknown }): void {
    this.server.to(room(payload.conversationId)).emit('offer:new', payload.offer);
  }

  @OnEvent('offer.updated')
  onOfferUpdated(payload: { conversationId: string; offer: unknown }): void {
    this.server.to(room(payload.conversationId)).emit('offer:update', payload.offer);
  }
}
