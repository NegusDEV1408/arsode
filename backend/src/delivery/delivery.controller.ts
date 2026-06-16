import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthUser } from '../auth/types/auth.types';
import { CouriersService } from './couriers.service';
import { DeliveryPricingService } from './delivery-pricing.service';
import { DeliveryService } from './delivery.service';
import {
  AvailabilityDto,
  ConfirmDeliveryDto,
  JobsQueryDto,
  QuoteDto,
  UpdateLocationDto,
} from './dto/delivery.dto';

@Controller('delivery')
export class DeliveryController {
  constructor(
    private readonly pricing: DeliveryPricingService,
    private readonly delivery: DeliveryService,
  ) {}

  /** Estimation du tarif avant achat (affichée au checkout). */
  @Post('quote')
  @HttpCode(HttpStatus.OK)
  quote(@Body() dto: QuoteDto) {
    return this.pricing.quote(
      { lat: dto.pickupLat, lng: dto.pickupLng },
      { lat: dto.dropoffLat, lng: dto.dropoffLng },
      dto.express,
    );
  }

  @Get('by-order/:orderId')
  byOrder(@Param('orderId', ParseUUIDPipe) orderId: string, @CurrentUser() user: AuthUser) {
    return this.delivery.getByOrder(orderId, user);
  }

  // ---- Actions livreur ----
  @Post(':id/accept')
  accept(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.delivery.accept(id, user);
  }

  @Post(':id/collect')
  collect(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.delivery.collect(id, user);
  }

  @Post(':id/transit')
  transit(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.delivery.transit(id, user);
  }

  @Post(':id/location')
  @HttpCode(HttpStatus.OK)
  location(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: UpdateLocationDto,
  ) {
    return this.delivery.updateLocation(id, user, dto.lat, dto.lng);
  }

  @Post(':id/confirm')
  @HttpCode(HttpStatus.OK)
  confirm(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: ConfirmDeliveryDto,
  ) {
    return this.delivery.confirmDelivery(id, user, dto.code);
  }
}

@Controller('courier')
export class CourierController {
  constructor(private readonly couriers: CouriersService) {}

  @Post('availability')
  @HttpCode(HttpStatus.OK)
  availability(@CurrentUser() user: AuthUser, @Body() dto: AvailabilityDto) {
    return this.couriers.setAvailability(user, dto.available);
  }

  @Post('location')
  @HttpCode(HttpStatus.OK)
  location(@CurrentUser() user: AuthUser, @Body() dto: UpdateLocationDto) {
    return this.couriers.updateLocation(user, dto.lat, dto.lng);
  }

  @Get('jobs')
  jobs(@CurrentUser() user: AuthUser, @Query() query: JobsQueryDto) {
    return this.couriers.availableJobs(user, query.lat, query.lng, query.radiusKm);
  }

  @Get('deliveries')
  deliveries(@CurrentUser() user: AuthUser) {
    return this.couriers.myDeliveries(user);
  }
}
