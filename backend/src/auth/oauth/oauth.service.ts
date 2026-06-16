import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OauthProvider } from '@prisma/client';
import { OAuth2Client } from 'google-auth-library';
import { createRemoteJWKSet, jwtVerify } from 'jose';

export interface OAuthIdentity {
  provider: OauthProvider;
  providerUserId: string;
  email: string | null;
  displayName: string | null;
  avatarUrl: string | null;
}

/**
 * Sur mobile, le SDK natif (Google/Apple/Facebook) obtient un jeton côté client ;
 * le backend le VÉRIFIE auprès du fournisseur avant d'émettre les jetons ARSODE.
 * On ne fait jamais confiance à un profil envoyé en clair par le client.
 */
@Injectable()
export class OAuthService {
  private readonly googleClient = new OAuth2Client();
  private readonly googleAudiences: string[];
  private readonly appleAudiences: string[];
  private readonly appleJwks = createRemoteJWKSet(
    new URL('https://appleid.apple.com/auth/keys'),
  );
  private readonly fbAppId: string;
  private readonly fbAppSecret: string;

  constructor(config: ConfigService) {
    this.googleAudiences = config
      .get<string>('GOOGLE_CLIENT_IDS', '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    this.appleAudiences = config
      .get<string>('APPLE_CLIENT_IDS', '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    this.fbAppId = config.get<string>('FACEBOOK_APP_ID', '');
    this.fbAppSecret = config.get<string>('FACEBOOK_APP_SECRET', '');
  }

  async verify(provider: OauthProvider, token: string): Promise<OAuthIdentity> {
    switch (provider) {
      case 'google':
        return this.verifyGoogle(token);
      case 'apple':
        return this.verifyApple(token);
      case 'facebook':
        return this.verifyFacebook(token);
      default:
        throw new UnauthorizedException('Fournisseur non supporté.');
    }
  }

  private async verifyGoogle(idToken: string): Promise<OAuthIdentity> {
    try {
      const ticket = await this.googleClient.verifyIdToken({
        idToken,
        audience: this.googleAudiences,
      });
      const p = ticket.getPayload();
      if (!p?.sub) throw new Error('payload vide');
      return {
        provider: 'google',
        providerUserId: p.sub,
        email: p.email ?? null,
        displayName: p.name ?? null,
        avatarUrl: p.picture ?? null,
      };
    } catch {
      throw new UnauthorizedException('Jeton Google invalide.');
    }
  }

  private async verifyApple(identityToken: string): Promise<OAuthIdentity> {
    try {
      const { payload } = await jwtVerify(identityToken, this.appleJwks, {
        issuer: 'https://appleid.apple.com',
        audience: this.appleAudiences,
      });
      if (!payload.sub) throw new Error('sub manquant');
      return {
        provider: 'apple',
        providerUserId: payload.sub,
        email: (payload.email as string) ?? null,
        // Apple ne renvoie le nom qu'au premier consentement ; il est géré côté client.
        displayName: null,
        avatarUrl: null,
      };
    } catch {
      throw new UnauthorizedException('Jeton Apple invalide.');
    }
  }

  private async verifyFacebook(accessToken: string): Promise<OAuthIdentity> {
    // 1) Vérifie que le jeton appartient bien à notre app (debug_token).
    const appToken = `${this.fbAppId}|${this.fbAppSecret}`;
    const debugRes = await fetch(
      `https://graph.facebook.com/debug_token?input_token=${encodeURIComponent(
        accessToken,
      )}&access_token=${encodeURIComponent(appToken)}`,
    );
    const debug = (await debugRes.json()) as {
      data?: { is_valid?: boolean; app_id?: string };
    };
    if (!debug.data?.is_valid || debug.data.app_id !== this.fbAppId) {
      throw new UnauthorizedException('Jeton Facebook invalide.');
    }

    // 2) Récupère le profil.
    const meRes = await fetch(
      `https://graph.facebook.com/me?fields=id,name,email,picture&access_token=${encodeURIComponent(
        accessToken,
      )}`,
    );
    if (!meRes.ok) {
      throw new UnauthorizedException('Profil Facebook inaccessible.');
    }
    const me = (await meRes.json()) as {
      id: string;
      name?: string;
      email?: string;
      picture?: { data?: { url?: string } };
    };
    return {
      provider: 'facebook',
      providerUserId: me.id,
      email: me.email ?? null,
      displayName: me.name ?? null,
      avatarUrl: me.picture?.data?.url ?? null,
    };
  }
}
