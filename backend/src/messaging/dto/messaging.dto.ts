import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

export const CreateConversationSchema = z
  .object({
    listingId: z.string().uuid().optional(),
    sellerId: z.string().uuid().optional(),
  })
  .refine((d) => d.listingId || d.sellerId, {
    message: 'listingId ou sellerId requis.',
  });
export class CreateConversationDto extends createZodDto(CreateConversationSchema) {}

export const SendMessageSchema = z
  .object({
    type: z.enum(['text', 'image', 'audio', 'location']).default('text'),
    body: z.string().max(5000).optional(),
    attachmentUrl: z.string().url().optional(),
    metadata: z.record(z.string(), z.unknown()).optional(),
  })
  .refine((d) => d.type !== 'text' || (d.body && d.body.trim().length > 0), {
    message: 'Un message texte doit avoir un contenu.',
    path: ['body'],
  })
  .refine((d) => !['image', 'audio'].includes(d.type) || !!d.attachmentUrl, {
    message: 'Une pièce jointe (URL) est requise.',
    path: ['attachmentUrl'],
  })
  .refine(
    (d) =>
      d.type !== 'location' ||
      (typeof d.metadata?.lat === 'number' && typeof d.metadata?.lng === 'number'),
    { message: 'Une localisation requiert lat/lng.', path: ['metadata'] },
  );
export class SendMessageDto extends createZodDto(SendMessageSchema) {}

export const ListMessagesSchema = z.object({
  before: z.string().datetime().optional(),
  limit: z.coerce.number().int().positive().max(50).default(30),
});
export class ListMessagesDto extends createZodDto(ListMessagesSchema) {}

export const MakeOfferSchema = z.object({
  amount: z.number().int().positive(),
});
export class MakeOfferDto extends createZodDto(MakeOfferSchema) {}

export const RespondOfferSchema = z
  .object({
    action: z.enum(['accept', 'reject', 'counter']),
    counterAmount: z.number().int().positive().optional(),
  })
  .refine((d) => d.action !== 'counter' || d.counterAmount !== undefined, {
    message: 'Une contre-offre requiert un montant.',
    path: ['counterAmount'],
  });
export class RespondOfferDto extends createZodDto(RespondOfferSchema) {}

export const ReportConversationSchema = z.object({
  reason: z.enum(['fraud', 'offensive', 'spam', 'other']).default('other'),
  details: z.string().max(1000).optional(),
});
export class ReportConversationDto extends createZodDto(ReportConversationSchema) {}
