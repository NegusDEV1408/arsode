import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Public } from '../auth/decorators/public.decorator';
import { AuthUser } from '../auth/types/auth.types';
import { CheckoutService } from './checkout.service';
import { CancelDto, CheckoutDto, DisputeDto } from './dto/orders.dto';
import { OrdersService } from './orders.service';
import { PaymentsService } from './payments.service';

@Controller('orders')
export class OrdersController {
  constructor(
    private readonly checkout: CheckoutService,
    private readonly orders: OrdersService,
  ) {}

  @Post('checkout')
  doCheckout(@CurrentUser() user: AuthUser, @Body() dto: CheckoutDto) {
    return this.checkout.checkout(user, dto);
  }

  @Get()
  mine(@CurrentUser() user: AuthUser) {
    return this.orders.listMine(user);
  }

  @Get('sales')
  sales(@CurrentUser() user: AuthUser) {
    return this.orders.listSales(user);
  }

  @Get(':id')
  detail(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.orders.findOne(id, user);
  }

  // ---- Vendeur ----
  @Post(':id/confirm')
  confirm(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.orders.confirm(id, user);
  }

  @Post(':id/prepare')
  prepare(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.orders.prepare(id, user);
  }

  @Post(':id/ship')
  ship(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.orders.ship(id, user);
  }

  @Post(':id/deliver')
  deliver(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.orders.markDelivered(id, user);
  }

  // ---- Acheteur ----
  @Post(':id/receive')
  receive(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.orders.confirmReceipt(id, user);
  }

  @Post(':id/dispute')
  dispute(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: DisputeDto,
  ) {
    return this.orders.dispute(id, user, dto.reason);
  }

  @Post(':id/cancel')
  cancel(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: CancelDto,
  ) {
    return this.orders.cancel(id, user, dto.reason);
  }
}

@Controller('payments')
export class PaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  /**
   * Webhook CinetPay (notify_url). Public : appelé par le fournisseur.
   * On ne fait pas confiance au corps — on revérifie le statut à la source.
   */
  @Public()
  @Post('cinetpay/webhook')
  @HttpCode(HttpStatus.OK)
  webhook(@Body() body: Record<string, string>) {
    const transactionId = body.cpm_trans_id ?? body.transaction_id;
    return this.payments.handleWebhook(transactionId);
  }

  @Get(':id/status')
  status(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.payments.getStatus(id, user.userId);
  }
}
