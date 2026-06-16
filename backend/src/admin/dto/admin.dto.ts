import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

export const RejectListingSchema = z.object({
  reason: z.string().min(3).max(300),
});
export class RejectListingDto extends createZodDto(RejectListingSchema) {}

export const ResolveReportSchema = z.object({
  action: z.enum(['actioned', 'dismissed']),
  note: z.string().max(300).optional(),
});
export class ResolveReportDto extends createZodDto(ResolveReportSchema) {}

export const SetUserStatusSchema = z.object({
  status: z.enum(['active', 'suspended', 'banned']),
  reason: z.string().max(300).optional(),
});
export class SetUserStatusDto extends createZodDto(SetUserStatusSchema) {}

export const ResolveDisputeSchema = z.object({
  resolution: z.enum(['refund_buyer', 'release_seller']),
  note: z.string().max(300).optional(),
});
export class ResolveDisputeDto extends createZodDto(ResolveDisputeSchema) {}

export const UsersQuerySchema = z.object({
  status: z.enum(['pending', 'active', 'suspended', 'banned', 'deleted']).optional(),
  q: z.string().max(80).optional(),
  limit: z.coerce.number().int().positive().max(100).default(50),
});
export class UsersQueryDto extends createZodDto(UsersQuerySchema) {}
