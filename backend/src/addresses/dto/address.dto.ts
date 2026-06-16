import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

const lat = z.number().min(-90).max(90);
const lng = z.number().min(-180).max(180);

export const CreateAddressSchema = z
  .object({
    label: z.string().max(40).optional(),
    recipient: z.string().min(2).max(120),
    phone: z.string().min(8).max(20),
    city: z.string().min(1).max(80),
    district: z.string().max(120).optional(),
    details: z.string().max(500).optional(),
    lat: lat.optional(),
    lng: lng.optional(),
    isDefault: z.boolean().optional(),
  })
  // lat et lng vont de pair.
  .refine((v) => (v.lat == null) === (v.lng == null), {
    message: 'lat et lng doivent être fournis ensemble',
    path: ['lat'],
  });
export class CreateAddressDto extends createZodDto(CreateAddressSchema) {}

export const UpdateAddressSchema = CreateAddressSchema.innerType().partial();
export class UpdateAddressDto extends createZodDto(UpdateAddressSchema) {}
