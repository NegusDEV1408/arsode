import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import twilio, { Twilio } from 'twilio';

/** Contrat commun à tous les fournisseurs SMS. */
export interface SmsProvider {
  send(to: string, body: string): Promise<void>;
}

/** Twilio — fournisseur international par défaut. */
export class TwilioProvider implements SmsProvider {
  private readonly logger = new Logger(TwilioProvider.name);
  private readonly client: Twilio;
  private readonly from: string;

  constructor(config: ConfigService) {
    const sid = config.getOrThrow<string>('TWILIO_ACCOUNT_SID');
    const token = config.getOrThrow<string>('TWILIO_AUTH_TOKEN');
    this.from = config.getOrThrow<string>('TWILIO_FROM');
    this.client = twilio(sid, token);
  }

  async send(to: string, body: string): Promise<void> {
    await this.client.messages.create({ to, from: this.from, body });
    this.logger.debug(`SMS Twilio envoyé à ${this.mask(to)}`);
  }

  private mask(phone: string): string {
    return phone.replace(/\d(?=\d{2})/g, '•');
  }
}

/**
 * Orange SMS API (Sénégal). Flux : obtention d'un token OAuth2 (Basic auth sur
 * les identifiants client) puis appel de l'endpoint outbound.
 * Doc : https://developer.orange.com/apis/sms
 */
export class OrangeProvider implements SmsProvider {
  private readonly logger = new Logger(OrangeProvider.name);
  private readonly basicAuth: string;
  private readonly senderAddress: string;
  private tokenCache: { value: string; expiresAt: number } | null = null;

  constructor(config: ConfigService) {
    const clientId = config.getOrThrow<string>('ORANGE_CLIENT_ID');
    const clientSecret = config.getOrThrow<string>('ORANGE_CLIENT_SECRET');
    this.senderAddress = config.getOrThrow<string>('ORANGE_SENDER_ADDRESS');
    this.basicAuth = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
  }

  private async getToken(): Promise<string> {
    const now = Date.now();
    if (this.tokenCache && this.tokenCache.expiresAt > now + 30_000) {
      return this.tokenCache.value;
    }
    const res = await fetch('https://api.orange.com/oauth/v3/token', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${this.basicAuth}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: 'grant_type=client_credentials',
    });
    if (!res.ok) {
      throw new Error(`Orange OAuth a échoué (${res.status})`);
    }
    const data = (await res.json()) as { access_token: string; expires_in: number };
    this.tokenCache = {
      value: data.access_token,
      expiresAt: now + data.expires_in * 1000,
    };
    return data.access_token;
  }

  async send(to: string, body: string): Promise<void> {
    const token = await this.getToken();
    const encodedSender = encodeURIComponent(this.senderAddress);
    const res = await fetch(
      `https://api.orange.com/smsmessaging/v1/outbound/${encodedSender}/requests`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          outboundSMSMessageRequest: {
            address: `tel:${to}`,
            senderAddress: this.senderAddress,
            outboundSMSTextMessage: { message: body },
          },
        }),
      },
    );
    if (!res.ok) {
      throw new Error(`Envoi SMS Orange a échoué (${res.status})`);
    }
    this.logger.debug(`SMS Orange envoyé à ${this.mask(to)}`);
  }

  private mask(phone: string): string {
    return phone.replace(/\d(?=\d{2})/g, '•');
  }
}
