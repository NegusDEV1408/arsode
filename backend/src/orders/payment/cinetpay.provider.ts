import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PaymentMethod } from '@prisma/client';
import {
  InitiatePaymentParams,
  InitiatePaymentResult,
  PaymentProvider,
  RemotePaymentStatus,
} from './payment-provider.interface';

/**
 * CinetPay — agrégateur Mobile Money (Orange Money, Wave, Free Money) + carte
 * pour la zone UEMOA. Flux :
 *   1. POST /v2/payment → renvoie une payment_url (page de paiement hébergée).
 *   2. Webhook (notify_url) → on NE fait PAS confiance au corps : on rappelle
 *      /v2/payment/check pour obtenir le statut réel.
 * Doc : https://docs.cinetpay.com
 */
@Injectable()
export class CinetPayProvider implements PaymentProvider {
  readonly name = 'cinetpay';
  private readonly logger = new Logger(CinetPayProvider.name);
  private readonly base = 'https://api-checkout.cinetpay.com/v2';
  private readonly apiKey: string;
  private readonly siteId: string;
  private readonly notifyUrl: string;
  private readonly returnUrl: string;

  constructor(config: ConfigService) {
    this.apiKey = config.getOrThrow<string>('CINETPAY_API_KEY');
    this.siteId = config.getOrThrow<string>('CINETPAY_SITE_ID');
    this.notifyUrl = config.getOrThrow<string>('CINETPAY_NOTIFY_URL');
    this.returnUrl = config.get<string>('CINETPAY_RETURN_URL', 'https://arsode.sn/payment/return');
  }

  private channels(method: PaymentMethod): string {
    return method === 'card' ? 'CREDIT_CARD' : 'MOBILE_MONEY';
  }

  async initiate(params: InitiatePaymentParams): Promise<InitiatePaymentResult> {
    // CinetPay exige des montants XOF multiples de 5.
    if (params.amount % 5 !== 0) {
      this.logger.warn(`Montant ${params.amount} non multiple de 5 (requis par CinetPay).`);
    }
    const body = {
      apikey: this.apiKey,
      site_id: this.siteId,
      transaction_id: params.transactionId,
      amount: params.amount,
      currency: 'XOF',
      description: params.description,
      notify_url: this.notifyUrl,
      return_url: this.returnUrl,
      channels: this.channels(params.method),
      customer_name: params.customer.name ?? 'Client ARSODE',
      customer_phone_number: params.customer.phone ?? '',
      customer_email: params.customer.email ?? '',
    };

    const res = await fetch(`${this.base}/payment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = (await res.json()) as {
      code?: string;
      message?: string;
      data?: { payment_url?: string; payment_token?: string };
    };
    if (data.code !== '201' || !data.data?.payment_url) {
      this.logger.error(`Échec initiation CinetPay : ${data.code} ${data.message}`);
      throw new Error('Initiation du paiement impossible.');
    }
    return {
      paymentUrl: data.data.payment_url,
      providerRef: params.transactionId,
    };
  }

  async checkStatus(transactionId: string): Promise<RemotePaymentStatus> {
    const res = await fetch(`${this.base}/payment/check`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        apikey: this.apiKey,
        site_id: this.siteId,
        transaction_id: transactionId,
      }),
    });
    const data = (await res.json()) as {
      code?: string;
      data?: { status?: string };
    };
    // code '00' / status 'ACCEPTED' = paiement réussi.
    if (data.code === '00' || data.data?.status === 'ACCEPTED') return 'succeeded';
    if (data.data?.status === 'REFUSED' || data.code === '600') return 'failed';
    return 'pending';
  }
}
