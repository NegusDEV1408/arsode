import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  OrangeProvider,
  SmsProvider,
  TwilioProvider,
} from './sms.providers';

/**
 * Façade SMS : choisit le fournisseur selon SMS_PROVIDER (twilio | orange)
 * et expose une méthode d'envoi unique au reste de l'application.
 */
@Injectable()
export class SmsService {
  private readonly logger = new Logger(SmsService.name);
  private readonly provider: SmsProvider;

  constructor(private readonly config: ConfigService) {
    const choice = this.config.get<string>('SMS_PROVIDER', 'twilio');
    this.provider =
      choice === 'orange'
        ? new OrangeProvider(this.config)
        : new TwilioProvider(this.config);
    this.logger.log(`Fournisseur SMS actif : ${choice}`);
  }

  async sendOtp(phone: string, code: string): Promise<void> {
    const message = `ARSODE : votre code de vérification est ${code}. Il expire dans quelques minutes. Ne le partagez jamais.`;
    await this.provider.send(phone, message);
  }
}
