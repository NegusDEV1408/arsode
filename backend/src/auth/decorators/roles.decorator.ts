import { SetMetadata } from '@nestjs/common';
import { StaffRole } from '@prisma/client';

export const ROLES_KEY = 'roles';

/** Restreint une route à certains rôles back-office : `@Roles('admin','moderator')`. */
export const Roles = (...roles: StaffRole[]) => SetMetadata(ROLES_KEY, roles);
