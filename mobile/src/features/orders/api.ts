import { useMutation } from '@tanstack/react-query';
import { api } from '@/lib/api';

export type DeliveryMethod = 'arsode_delivery' | 'seller_delivery' | 'pickup_in_person' | 'pickup_point';
export type PaymentMethod = 'orange_money' | 'wave' | 'free_money' | 'card' | 'cash_on_delivery' | 'wallet';

export interface CheckoutInput {
  items: { listingId: string; quantity: number }[];
  deliveryMethod: DeliveryMethod;
  paymentMethod: PaymentMethod;
  addressId?: string;
}

export interface CheckoutResult {
  orderGroup: {
    id: string;
    subtotal: string;
    deliveryFee: string;
    total: string;
    sellerCount: number;
  };
  payment: {
    paymentId: string;
    method: string;
    status: 'pending' | 'succeeded';
    paymentUrl?: string | null;
  };
}

export function useCheckout() {
  return useMutation({
    mutationFn: (input: CheckoutInput) => api.post<CheckoutResult>('/orders/checkout', input),
  });
}
