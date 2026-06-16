import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

// Numéro sénégalais au format E.164 : +221 suivi de 9 chiffres.
const senegalPhone = z
  .string()
  .regex(/^\+221\d{9}$/, 'Numéro invalide (format attendu : +221XXXXXXXXX)');

// Mot de passe : 8+ caractères, au moins une lettre et un chiffre.
const strongPassword = z
  .string()
  .min(8, 'Au moins 8 caractères')
  .regex(/[A-Za-z]/, 'Doit contenir une lettre')
  .regex(/\d/, 'Doit contenir un chiffre');

const accountType = z.enum(['buyer', 'individual_seller', 'pro_shop']);
const otpPurpose = z.enum(['phone_verification', 'password_reset', 'login_2fa']);

export const RegisterSchema = z.object({
  email: z.string().email().optional(),
  phone: senegalPhone,
  password: strongPassword,
  accountType: accountType.default('buyer'),
  firstName: z.string().min(1).max(80).optional(),
  lastName: z.string().min(1).max(80).optional(),
  displayName: z.string().min(2).max(60),
  city: z.string().max(80).optional(),
  preferredLanguage: z.enum(['fr', 'wo', 'en']).default('fr'),
  referralCode: z.string().max(20).optional(),
});
export class RegisterDto extends createZodDto(RegisterSchema) {}

export const LoginSchema = z
  .object({
    email: z.string().email().optional(),
    phone: senegalPhone.optional(),
    password: z.string().min(1),
  })
  .refine((d) => d.email || d.phone, {
    message: 'Email ou téléphone requis',
  });
export class LoginDto extends createZodDto(LoginSchema) {}

export const RefreshSchema = z.object({
  refreshToken: z.string().min(10),
});
export class RefreshDto extends createZodDto(RefreshSchema) {}

export const RequestOtpSchema = z.object({
  phone: senegalPhone,
  purpose: otpPurpose.default('phone_verification'),
});
export class RequestOtpDto extends createZodDto(RequestOtpSchema) {}

export const VerifyOtpSchema = z.object({
  phone: senegalPhone,
  code: z.string().length(6, 'Code à 6 chiffres'),
  purpose: otpPurpose.default('phone_verification'),
});
export class VerifyOtpDto extends createZodDto(VerifyOtpSchema) {}

export const ForgotPasswordSchema = z.object({
  phone: senegalPhone,
});
export class ForgotPasswordDto extends createZodDto(ForgotPasswordSchema) {}

export const ResetPasswordSchema = z.object({
  phone: senegalPhone,
  code: z.string().length(6),
  newPassword: strongPassword,
});
export class ResetPasswordDto extends createZodDto(ResetPasswordSchema) {}

export const OAuthSchema = z.object({
  // Jeton émis par le SDK natif côté mobile, vérifié côté serveur.
  token: z.string().min(10),
});
export class OAuthDto extends createZodDto(OAuthSchema) {}
