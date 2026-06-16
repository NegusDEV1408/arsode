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
import { DeliveryService } from './delivery.service';

const room = (deliveryId: string) => `delivery:${deliveryId}`;

/**
 * Suivi de livraison en temps réel (Socket.io, namespace /track).
 * L'acheteur suit la position du livreur sur la carte ; le statut progresse
 * (Préparation → Collecte → En route → Livré).
 */
@WebSocketGateway({ namespace: '/track', cors: { origin: true, credentials: true } })
export class DeliveryGateway implements OnGatewayConnection {
  private readonly logger = new Logger(DeliveryGateway.name);
  @WebSocketServer() server!: Server;

  constructor(
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly delivery: DeliveryService,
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

  @SubscribeMessage('delivery:track')
  async track(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { orderId: string },
  ): Promise<{ tracking: boolean }> {
    try {
      const delivery = await this.delivery.getByOrder(data.orderId, {
        userId: client.data.userId,
        accountType: 'buyer',
        staffRole: null,
        isCourier: false,
      });
      await client.join(room(delivery.id));
      return { tracking: true };
    } catch {
      return { tracking: false };
    }
  }

  @OnEvent('delivery.location')
  onLocation(payload: { deliveryId: string; lat: number; lng: number }): void {
    this.server.to(room(payload.deliveryId)).emit('delivery:location', payload);
  }

  @OnEvent('delivery.status')
  onStatus(payload: { deliveryId: string; status: string }): void {
    this.server.to(room(payload.deliveryId)).emit('delivery:status', payload);
  }
}
