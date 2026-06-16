import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

export const CheckoutSchema = z.object({
  items: z
    .array(
      z.object({
        listingId: z.string().uuid(),
        variantId: z.string().uuid().optional(),
        quantity: z.number().int().positive().max(99).default(1),
      }),
    )
    .min(1, 'Le panier est vide.'),
  addressId: z.string().uuid().optional(),
  deliveryMethod: z.enum([
    'arsode_delivery',
    'seller_delivery',
    'pickup_in_person',
    'pickup_point',
  ]),
  paymentMethod: z.enum([
    'orange_money',
    'wave',
    'free_money',
    'card',
    'cash_on_delivery',
    'wallet',
  ]),
  promoCode: z.string().max(20).optional(),
});
export class CheckoutDto extends createZodDto(CheckoutSchema) {}

export const DisputeSchema = z.object({
  reason: z.string().min(5).max(1000),
});
export class DisputeDto extends createZodDto(DisputeSchema) {}

export const CancelSchema = z.object({
  reason: z.string().max(1000).optional(),
});
export class CancelDto extends createZodDto(CancelSchema) {}
