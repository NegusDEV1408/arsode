import {
  BadRequestException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OtpPurpose } from '@prisma/client';
import { createHash, randomInt } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { SmsService } from './sms/sms.service';

/**
 * Gère le cycle de vie des codes OTP par SMS :
 *  - génération d'un code à 6 chiffres ;
 *  - stockage du HACHAGE uniquement (jamais le code en clair) ;
 *  - invalidation des codes précédents non consommés ;
 *  - vérification avec compteur de tentatives.
 */
@Injectable()
export class OtpService {
  private readonly logger = new Logger(OtpService.name);
  private readonly ttlMinutes: number;
  private readonly maxAttempts: number;

  constructor(
    private readonly prisma: PrismaService,
    private readonly sms: SmsService,
    config: ConfigService,
  ) {
    this.ttlMinutes = Number(config.get('OTP_TTL_MINUTES', '10'));
    this.maxAttempts = Number(config.get('OTP_MAX_ATTEMPTS', '5'));
  }

  private hash(code: string): string {
    return createHash('sha256').update(code).digest('hex');
  }

  /** Génère, stocke et envoie un OTP. Renvoie silencieusement pour ne pas révéler l'existence d'un compte. */
  async issue(phone: string, purpose: OtpPurpose, userId?: string): Promise<void> {
    // Invalide les codes encore actifs pour ce couple (phone, purpose).
    await this.prisma.otpCode.updateMany({
      where: { phone, purpose, consumedAt: null },
      data: { consumedAt: new Date() },
    });

    const code = randomInt(0, 1_000_000).toString().padStart(6, '0');
    const expiresAt = new Date(Date.now() + this.ttlMinutes * 60_000);

    await this.prisma.otpCode.create({
      data: {
        userId: userId ?? null,
        phone,
        codeHash: this.hash(code),
        purpose,
        expiresAt,
      },
    });

    await this.sms.sendOtp(phone, code);
    this.logger.debug(`OTP émis (${purpose}) pour un numéro masqué`);
  }

  /**
   * Vérifie un code. Lève une exception si invalide/expiré/trop de tentatives.
   * Marque le code comme consommé en cas de succès.
   */
  async verify(phone: string, code: string, purpose: OtpPurpose): Promise<void> {
    const record = await this.prisma.otpCode.findFirst({
      where: { phone, purpose, consumedAt: null },
      orderBy: { createdAt: 'desc' },
    });

    if (!record || record.expiresAt < new Date()) {
      throw new BadRequestException('Code invalide ou expiré.');
    }
    if (record.attempts >= this.maxAttempts) {
      throw new BadRequestException('Trop de tentatives. Demandez un nouveau code.');
    }

    const matches = record.codeHash === this.hash(code);
    if (!matches) {
      await this.prisma.otpCode.update({
        where: { id: record.id },
        data: { attempts: { increment: 1 } },
      });
      throw new BadRequestException('Code incorrect.');
    }

    await this.prisma.otpCode.update({
      where: { id: record.id },
      data: { consumedAt: new Date() },
    });
  }
}
