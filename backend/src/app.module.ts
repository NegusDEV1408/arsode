import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD, APP_PIPE } from '@nestjs/core';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { ZodValidationPipe } from 'nestjs-zod';
import { AuthModule } from './auth/auth.module';
import { JwtAuthGuard } from './auth/guards/jwt-auth.guard';
import { AddressesModule } from './addresses/addresses.module';
import { AdminModule } from './admin/admin.module';
import { DeliveryModule } from './delivery/delivery.module';
import { ListingsModule } from './listings/listings.module';
import { MessagingModule } from './messaging/messaging.module';
import { OrdersModule } from './orders/orders.module';
import { PrismaModule } from './prisma/prisma.module';
import { WalletModule } from './wallet/wallet.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    // Rate limiting global : 1000 req/min par défaut (override par route via @Throttle).
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 1000 }]),
    ScheduleModule.forRoot(),
    EventEmitterModule.forRoot(),
    PrismaModule,
    WalletModule,
    AuthModule,
    ListingsModule,
    OrdersModule,
    DeliveryModule,
    AddressesModule,
    AdminModule,
    MessagingModule,
  ],
  providers: [
    // Validation Zod sur toutes les requêtes (DTO créés avec createZodDto).
    { provide: APP_PIPE, useClass: ZodValidationPipe },
    // JWT exigé par défaut ; les routes @Public() sont exemptées.
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    // Limitation de débit globale.
    { provide: APP_GUARD, useClass: ThrottlerGuard },
  ],
})
export class AppModule {}
