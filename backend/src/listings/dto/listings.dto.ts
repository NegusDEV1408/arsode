import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

const conditionEnum = z.enum(['new', 'like_new', 'good', 'acceptable']);
const priceTypeEnum = z.enum(['fixed', 'negotiable']);

const imageInput = z.object({
  url: z.string().url(),
  blurhash: z.string().max(60).optional(),
});

const variantInput = z.object({
  sku: z.string().max(60).optional(),
  attributes: z.record(z.string(), z.string()),
  price: z.number().int().nonnegative(),
  stock: z.number().int().nonnegative().default(0),
});

// ----- Création -----
export const CreateListingSchema = z
  .object({
    title: z.string().min(3).max(140),
    description: z.string().max(5000).optional(),
    categoryId: z.string().uuid(),
    shopId: z.string().uuid().optional(),
    price: z.number().int().nonnegative().default(0),
    priceType: priceTypeEnum.default('fixed'),
    isFree: z.boolean().default(false),
    exchangeAllowed: z.boolean().default(false),
    condition: conditionEnum.default('good'),
    stock: z.number().int().positive().default(1),
    city: z.string().max(80).optional(),
    district: z.string().max(120).optional(),
    lat: z.number().min(-90).max(90).optional(),
    lng: z.number().min(-180).max(180).optional(),
    allowsDelivery: z.boolean().default(false),
    allowsPickup: z.boolean().default(true),
    images: z.array(imageInput).max(10).optional(),
    variants: z.array(variantInput).max(50).optional(),
    publish: z.boolean().default(false),
    durationDays: z.union([z.literal(30), z.literal(60), z.literal(90)]).default(30),
  })
  .refine((d) => !d.isFree || d.price === 0, {
    message: 'Une annonce gratuite (don) doit avoir un prix de 0.',
    path: ['price'],
  })
  .refine((d) => (d.lat === undefined) === (d.lng === undefined), {
    message: 'lat et lng doivent être fournis ensemble.',
    path: ['lat'],
  });
export class CreateListingDto extends createZodDto(CreateListingSchema) {}

// ----- Mise à jour (sous-ensemble modifiable) -----
export const UpdateListingSchema = z
  .object({
    title: z.string().min(3).max(140).optional(),
    description: z.string().max(5000).optional(),
    categoryId: z.string().uuid().optional(),
    price: z.number().int().nonnegative().optional(),
    priceType: priceTypeEnum.optional(),
    isFree: z.boolean().optional(),
    exchangeAllowed: z.boolean().optional(),
    condition: conditionEnum.optional(),
    stock: z.number().int().positive().optional(),
    city: z.string().max(80).optional(),
    district: z.string().max(120).optional(),
    lat: z.number().min(-90).max(90).optional(),
    lng: z.number().min(-180).max(180).optional(),
    allowsDelivery: z.boolean().optional(),
    allowsPickup: z.boolean().optional(),
    images: z.array(imageInput).max(10).optional(),
  })
  .refine((d) => (d.lat === undefined) === (d.lng === undefined), {
    message: 'lat et lng doivent être fournis ensemble.',
    path: ['lat'],
  });
export class UpdateListingDto extends createZodDto(UpdateListingSchema) {}

export const PublishListingSchema = z.object({
  durationDays: z.union([z.literal(30), z.literal(60), z.literal(90)]).default(30),
});
export class PublishListingDto extends createZodDto(PublishListingSchema) {}

// ----- Recherche (query string → types coercés) -----
const boolish = z.preprocess(
  (v) => (v === undefined ? undefined : v === 'true' || v === true),
  z.boolean().optional(),
);

const conditionList = z.preprocess(
  (v) => (typeof v === 'string' ? v.split(',').filter(Boolean) : v),
  z.array(conditionEnum).optional(),
);

export const SearchListingsSchema = z
  .object({
    q: z.string().max(140).optional(),
    categoryId: z.string().uuid().optional(),
    priceMin: z.coerce.number().int().nonnegative().optional(),
    priceMax: z.coerce.number().int().nonnegative().optional(),
    condition: conditionList,
    sellerType: z.enum(['individual', 'pro', 'verified']).optional(),
    delivery: boolish,
    pickup: boolish,
    city: z.string().max(80).optional(),
    lat: z.coerce.number().min(-90).max(90).optional(),
    lng: z.coerce.number().min(-180).max(180).optional(),
    radiusKm: z.coerce.number().positive().max(200).optional(),
    sort: z
      .enum(['relevance', 'price_asc', 'price_desc', 'recent', 'popular', 'rating'])
      .default('relevance'),
    page: z.coerce.number().int().positive().default(1),
    limit: z.coerce.number().int().positive().max(50).default(20),
  })
  .refine((d) => (d.lat === undefined) === (d.lng === undefined), {
    message: 'lat et lng doivent être fournis ensemble.',
    path: ['lat'],
  });
export class SearchListingsDto extends createZodDto(SearchListingsSchema) {}
