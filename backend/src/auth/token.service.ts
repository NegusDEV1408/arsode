import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { User } from '@prisma/client';
import { createHash, randomBytes } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { JwtPayload } from './types/auth.types';

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  expiresIn: string;
}

/**
 * Émission et rotation des jetons.
 *  - Access token : JWT court (15 min par défaut).
 *  - Refresh token : secret aléatoire haute-entropie, stocké HACHÉ (SHA-256)
 *    en base. Format renvoyé au client : `<id>.<secret>` pour permettre une
 *    recherche directe par id sans scanner toute la table. Rotation à chaque
 *    usage (l'ancien est révoqué, un nouveau est émis).
 */
@Injectable()
export class TokenService {
  private readonly accessSecret: string;
  private readonly accessTtl: string;
  private readonly refreshTtlMs: number;

  constructor(
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
    config: ConfigService,
  ) {
    this.accessSecret = config.getOrThrow<string>('JWT_ACCESS_SECRET');
    this.accessTtl = config.get<string>('JWT_ACCESS_TTL', '15m');
    const days = Number(config.get('REFRESH_TTL_DAYS', '30'));
    this.refreshTtlMs = days * 24 * 60 * 60 * 1000;
  }

  private hash(secret: string): string {
    return createHash('sha256').update(secret).digest('hex');
  }

  private signAccess(user: Pick<User, 'id' | 'accountType' | 'staffRole' | 'isCourier'>): string {
    const payload: JwtPayload = {
      sub: user.id,
      accountType: user.accountType,
      staffRole: user.staffRole,
      isCourier: user.isCourier,
      type: 'access',
    };
    return this.jwt.sign(payload, {
      secret: this.accessSecret,
      expiresIn: this.accessTtl,
    });
  }

  private async createRefreshToken(
    userId: string,
    deviceInfo?: string,
    ip?: string,
  ): Promise<string> {
    const secret = randomBytes(32).toString('hex');
    const row = await this.prisma.refreshToken.create({
      data: {
        userId,
        tokenHash: this.hash(secret),
        deviceInfo: deviceInfo ?? null,
        // ipAddress est une colonne PostGIS/inet non typée par Prisma : on l'écrit en SQL si besoin.
        expiresAt: new Date(Date.now() + this.refreshTtlMs),
      },
    });
    if (ip) {
      await this.prisma.$executeRaw`UPDATE refresh_tokens SET ip_address = ${ip}::inet WHERE id = ${row.id}::uuid`;
    }
    return `${row.id}.${secret}`;
  }

  /** Émet une paire (access + refresh) pour un utilisateur. */
  async issuePair(
    user: Pick<User, 'id' | 'accountType' | 'staffRole' | 'isCourier'>,
    deviceInfo?: string,
    ip?: string,
  ): Promise<TokenPair> {
    const accessToken = this.signAccess(user);
    const refreshToken = await this.createRefreshToken(user.id, deviceInfo, ip);
    return { accessToken, refreshToken, expiresIn: this.accessTtl };
  }

  /** Valide un refresh token, le révoque (rotation) et en émet un nouveau. */
  async rotate(rawToken: string, ip?: string): Promise<TokenPair> {
    const [id, secret] = rawToken.split('.');
    if (!id || !secret) {
      throw new UnauthorizedException('Refresh token invalide.');
    }

    const row = await this.prisma.refreshToken.findUnique({
      where: { id },
      include: { user: true },
    });

    const valid =
      row &&
      !row.revokedAt &&
      row.expiresAt > new Date() &&
      row.tokenHash === this.hash(secret);

    if (!valid || !row) {
      throw new UnauthorizedException('Session expirée. Reconnectez-vous.');
    }
    if (row.user.status === 'banned' || row.user.status === 'deleted') {
      throw new UnauthorizedException('Compte indisponible.');
    }

    // Rotation : on révoque l'ancien et on émet une nouvelle paire.
    await this.prisma.refreshToken.update({
      where: { id: row.id },
      data: { revokedAt: new Date() },
    });

    return this.issuePair(row.user, row.deviceInfo ?? undefined, ip);
  }

  /** Révoque un refresh token précis (déconnexion). */
  async revoke(rawToken: string): Promise<void> {
    const [id] = rawToken.split('.');
    if (!id) return;
    await this.prisma.refreshToken.updateMany({
      where: { id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  /** Révoque toutes les sessions d'un utilisateur (reset mot de passe, sécurité). */
  async revokeAllForUser(userId: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }
}
