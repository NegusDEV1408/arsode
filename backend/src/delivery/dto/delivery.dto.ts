import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

const coord = {
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
};

export const QuoteSchema = z.object({
  pickupLat: coord.lat,
  pickupLng: coord.lng,
  dropoffLat: coord.lat,
  dropoffLng: coord.lng,
  express: z.coerce.boolean().optional().default(false),
});
export class QuoteDto extends createZodDto(QuoteSchema) {}

export const UpdateLocationSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});
export class UpdateLocationDto extends createZodDto(UpdateLocationSchema) {}

export const AvailabilitySchema = z.object({
  available: z.boolean(),
});
export class AvailabilityDto extends createZodDto(AvailabilitySchema) {}

export const ConfirmDeliverySchema = z.object({
  code: z.string().regex(/^\d{4}$/, 'Code à 4 chiffres'),
});
export class ConfirmDeliveryDto extends createZodDto(ConfirmDeliverySchema) {}

export const JobsQuerySchema = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
  radiusKm: z.coerce.number().positive().max(50).default(10),
});
export class JobsQueryDto extends createZodDto(JobsQuerySchema) {}
