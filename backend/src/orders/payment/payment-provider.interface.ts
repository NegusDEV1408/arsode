import { PaymentMethod } from '@prisma/client';

export interface InitiatePaymentParams {
  transactionId: string; // identifiant unique côté ARSODE (= payment.id)
  amount: number; // FCFA
  method: PaymentMethod;
  description: string;
  customer: {
    name?: string;
    phone?: string;
    email?: string;
  };
}

export interface InitiatePaymentResult {
  paymentUrl: string;
  providerRef: string;
}

export type RemotePaymentStatus = 'succeeded' | 'pending' | 'failed';

export interface PaymentProvider {
  readonly name: string;
  initiate(params: InitiatePaymentParams): Promise<InitiatePaymentResult>;
  /** Vérifie le statut réel auprès du fournisseur (ne jamais se fier au corps du webhook). */
  checkStatus(transactionId: string): Promise<RemotePaymentStatus>;
}

export const PAYMENT_PROVIDER = Symbol('PAYMENT_PROVIDER');
