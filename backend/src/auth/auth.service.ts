import {
  ConflictException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { OauthProvider, Prisma, User } from '@prisma/client';
import { randomBytes } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import {
  ForgotPasswordDto,
  LoginDto,
  RegisterDto,
  ResetPasswordDto,
  VerifyOtpDto,
} from './dto/auth.dto';
import { OAuthService } from './oauth/oauth.service';
import { OtpService } from './otp.service';
import { PasswordService } from './password.service';
import { TokenPair, TokenService } from './token.service';

interface RequestContext {
  ip?: string;
  deviceInfo?: string;
}

const PUBLIC_USER_INCLUDE = {
  profile: {
    select: {
      displayName: true,
      handle: true,
      avatarUrl: true,
      city: true,
      preferredLanguage: true,
      buyerTrustLevel: true,
    },
  },
} satisfies Prisma.UserInclude;

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly tokens: TokenService,
    private readonly otp: OtpService,
    private readonly oauth: OAuthService,
  ) {}

  // ---------------------------------------------------------------------------
  // Inscription
  // ---------------------------------------------------------------------------
  async register(dto: RegisterDto, ctx: RequestContext) {
    const passwordHash = await this.passwords.hash(dto.password);
    const isSeller = dto.accountType !== 'buyer';

    let user: User;
    try {
      user = await this.prisma.$transaction(async (tx) => {
        const created = await tx.user.create({
          data: {
            email: dto.email ?? null,
            phone: dto.phone,
            passwordHash,
            accountType: dto.accountType,
            status: 'active',
            profile: {
              create: {
                displayName: dto.displayName,
                firstName: dto.firstName ?? null,
                lastName: dto.lastName ?? null,
                city: dto.city ?? null,
                preferredLanguage: dto.preferredLanguage,
              },
            },
            wallet: { create: {} },
            notificationPreferences: { create: {} },
          },
        });

        if (isSeller) {
          await tx.sellerProfile.create({ data: { userId: created.id } });
          await tx.sellerStats.create({ data: { userId: created.id } });
        }

        // Code de parrainage personnel du nouvel utilisateur.
        await tx.referral.create({
          data: { referrerId: created.id, code: this.generateReferralCode() },
        });

        return created;
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new ConflictException('Email ou téléphone déjà utilisé.');
      }
      throw e;
    }

    // Parrainage entrant (best-effort : ne bloque jamais l'inscription).
    if (dto.referralCode) {
      await this.applyReferral(dto.referralCode, user.id).catch((err) =>
        this.logger.warn(`Parrainage ignoré : ${err.message}`),
      );
    }

    // Envoi de l'OTP de vérification du numéro.
    await this.otp.issue(dto.phone, 'phone_verification', user.id);

    const tokens = await this.tokens.issuePair(user, ctx.deviceInfo, ctx.ip);
    return this.buildAuthResponse(user.id, tokens);
  }

  // ---------------------------------------------------------------------------
  // Connexion email / téléphone + mot de passe
  // ---------------------------------------------------------------------------
  async login(dto: LoginDto, ctx: RequestContext) {
    const user = await this.prisma.user.findFirst({
      where: dto.email ? { email: dto.email } : { phone: dto.phone },
    });

    if (!user || !user.passwordHash) {
      throw new UnauthorizedException('Identifiants incorrects.');
    }
    const ok = await this.passwords.compare(dto.password, user.passwordHash);
    if (!ok) {
      throw new UnauthorizedException('Identifiants incorrects.');
    }
    this.assertUsable(user);

    await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    const tokens = await this.tokens.issuePair(user, ctx.deviceInfo, ctx.ip);
    return this.buildAuthResponse(user.id, tokens);
  }

  // ---------------------------------------------------------------------------
  // Rafraîchissement / déconnexion
  // ---------------------------------------------------------------------------
  refresh(refreshToken: string, ctx: RequestContext): Promise<TokenPair> {
    return this.tokens.rotate(refreshToken, ctx.ip);
  }

  async logout(refreshToken: string): Promise<{ success: true }> {
    await this.tokens.revoke(refreshToken);
    return { success: true };
  }

  // ---------------------------------------------------------------------------
  // OTP : vérification du numéro
  // ---------------------------------------------------------------------------
  async requestPhoneOtp(phone: string): Promise<{ success: true }> {
    const user = await this.prisma.user.findUnique({ where: { phone } });
    if (user) {
      await this.otp.issue(phone, 'phone_verification', user.id);
    }
    // Réponse identique que le compte existe ou non (anti-énumération).
    return { success: true };
  }

  async verifyPhone(dto: VerifyOtpDto) {
    await this.otp.verify(dto.phone, dto.code, 'phone_verification');
    const user = await this.prisma.user.findUnique({ where: { phone: dto.phone } });
    if (!user) throw new UnauthorizedException();

    await this.prisma.user.update({
      where: { id: user.id },
      data: { phoneVerifiedAt: new Date(), status: 'active' },
    });
    if (user.accountType !== 'buyer') {
      await this.prisma.sellerProfile.update({
        where: { userId: user.id },
        data: { phoneVerified: true },
      });
    }
    return { success: true };
  }

  // ---------------------------------------------------------------------------
  // Mot de passe oublié (par OTP SMS)
  // ---------------------------------------------------------------------------
  async forgotPassword(dto: ForgotPasswordDto): Promise<{ success: true }> {
    const user = await this.prisma.user.findUnique({ where: { phone: dto.phone } });
    if (user) {
      await this.otp.issue(dto.phone, 'password_reset', user.id);
    }
    return { success: true };
  }

  async resetPassword(dto: ResetPasswordDto): Promise<{ success: true }> {
    await this.otp.verify(dto.phone, dto.code, 'password_reset');
    const user = await this.prisma.user.findUnique({ where: { phone: dto.phone } });
    if (!user) throw new UnauthorizedException();

    const passwordHash = await this.passwords.hash(dto.newPassword);
    await this.prisma.user.update({
      where: { id: user.id },
      data: { passwordHash },
    });
    // Sécurité : on invalide toutes les sessions existantes.
    await this.tokens.revokeAllForUser(user.id);
    return { success: true };
  }

  // ---------------------------------------------------------------------------
  // OAuth (Google / Apple / Facebook)
  // ---------------------------------------------------------------------------
  async oauthLogin(provider: OauthProvider, token: string, ctx: RequestContext) {
    const identity = await this.oauth.verify(provider, token);

    // 1) Compte déjà lié à ce fournisseur ?
    const existingLink = await this.prisma.userOauthAccount.findUnique({
      where: {
        provider_providerUserId: {
          provider: identity.provider,
          providerUserId: identity.providerUserId,
        },
      },
      include: { user: true },
    });
    if (existingLink) {
      this.assertUsable(existingLink.user);
      const tokens = await this.tokens.issuePair(existingLink.user, ctx.deviceInfo, ctx.ip);
      return this.buildAuthResponse(existingLink.user.id, tokens);
    }

    // 2) Rapprochement par email vérifié.
    let user: User | null = identity.email
      ? await this.prisma.user.findUnique({ where: { email: identity.email } })
      : null;

    // 3) Création d'un nouveau compte si nécessaire.
    if (!user) {
      user = await this.prisma.user.create({
        data: {
          email: identity.email ?? null,
          accountType: 'buyer',
          status: 'active',
          emailVerifiedAt: identity.email ? new Date() : null,
          profile: {
            create: { displayName: identity.displayName ?? 'Utilisateur ARSODE', avatarUrl: identity.avatarUrl },
          },
          wallet: { create: {} },
          notificationPreferences: { create: {} },
        },
      });
      await this.prisma.referral.create({
        data: { referrerId: user.id, code: this.generateReferralCode() },
      });
    } else {
      this.assertUsable(user);
    }

    // 4) Lien fournisseur.
    await this.prisma.userOauthAccount.create({
      data: {
        userId: user.id,
        provider: identity.provider,
        providerUserId: identity.providerUserId,
      },
    });

    const tokens = await this.tokens.issuePair(user, ctx.deviceInfo, ctx.ip);
    return this.buildAuthResponse(user.id, tokens);
  }

  // ---------------------------------------------------------------------------
  // Profil courant
  // ---------------------------------------------------------------------------
  me(userId: string) {
    return this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        phone: true,
        accountType: true,
        status: true,
        kycStatus: true,
        phoneVerifiedAt: true,
        emailVerifiedAt: true,
        profile: PUBLIC_USER_INCLUDE.profile,
      },
    });
  }

  // ---------------------------------------------------------------------------
  // Helpers privés
  // ---------------------------------------------------------------------------
  private assertUsable(user: User): void {
    if (user.status === 'banned' || user.status === 'deleted') {
      throw new UnauthorizedException('Compte indisponible.');
    }
    if (user.status === 'suspended') {
      throw new UnauthorizedException('Compte suspendu. Contactez le support.');
    }
  }

  private async buildAuthResponse(userId: string, tokens: TokenPair) {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        phone: true,
        accountType: true,
        status: true,
        kycStatus: true,
        phoneVerifiedAt: true,
        profile: PUBLIC_USER_INCLUDE.profile,
      },
    });
    return { user, ...tokens };
  }

  private async applyReferral(code: string, refereeId: string): Promise<void> {
    const owner = await this.prisma.referral.findUnique({ where: { code } });
    if (!owner || owner.referrerId === refereeId) return;
    await this.prisma.referral.create({
      data: {
        referrerId: owner.referrerId,
        refereeId,
        code: this.generateReferralCode(),
        status: 'pending', // crédité à la 1re vente du filleul par le module orders
      },
    });
  }

  private generateReferralCode(): string {
    return randomBytes(5).toString('hex').toUpperCase(); // 10 caractères
  }
}
