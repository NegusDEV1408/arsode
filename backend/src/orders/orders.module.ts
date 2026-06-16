import { Module } from '@nestjs/common';
import { DeliveryModule } from '../delivery/delivery.module';
import { CheckoutService } from './checkout.service';
import { EscrowService } from './escrow.service';
import { OrdersController, PaymentsController } from './orders.controller';
import { OrdersService } from './orders.service';
import { OrdersTasksService } from './orders-tasks.service';
import { CinetPayProvider } from './payment/cinetpay.provider';
import { PAYMENT_PROVIDER } from './payment/payment-provider.interface';
import { PaymentsService } from './payments.service';

@Module({
  imports: [DeliveryModule],
  controllers: [OrdersController, PaymentsController],
  providers: [
    CheckoutService,
    OrdersService,
    PaymentsService,
    EscrowService,
    OrdersTasksService,
    // Provider de paiement interchangeable (CinetPay par défaut).
    { provide: PAYMENT_PROVIDER, useClass: CinetPayProvider },
  ],
  exports: [OrdersService, EscrowService],
})
export class OrdersModule {}
