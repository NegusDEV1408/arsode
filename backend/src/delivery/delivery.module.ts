import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { CouriersService } from './couriers.service';
import { CourierController, DeliveryController } from './delivery.controller';
import { DeliveryGateway } from './delivery.gateway';
import { DeliveryPricingService } from './delivery-pricing.service';
import { DeliveryService } from './delivery.service';

@Module({
  imports: [JwtModule.register({})],
  controllers: [DeliveryController, CourierController],
  providers: [DeliveryService, CouriersService, DeliveryPricingService, DeliveryGateway],
  // DeliveryPricingService est exporté pour le calcul du tarif au checkout (module orders).
  exports: [DeliveryPricingService],
})
export class DeliveryModule {}
