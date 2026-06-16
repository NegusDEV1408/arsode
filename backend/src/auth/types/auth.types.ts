import { AccountType, StaffRole } from '@prisma/client';

/** Contenu signé dans le JWT d'accès. */
export interface JwtPayload {
  sub: string; // user id
  accountType: AccountType;
  staffRole: StaffRole | null;
  isCourier: boolean;
  type: 'access';
}

/** Objet attaché à `request.user` après validation du JWT. */
export interface AuthUser {
  userId: string;
  accountType: AccountType;
  staffRole: StaffRole | null;
  isCourier: boolean;
}
