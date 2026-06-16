/**
 * ARSODE — Seed de développement / démo.
 * Idempotent : ré-exécutable sans créer de doublons.
 *
 *   npm run prisma:generate
 *   npm run prisma:deploy      # applique le schéma (plans + catégories racines)
 *   npx prisma db seed         # ce script
 *
 * Mot de passe de tous les comptes démo : « Demo1234 ».
 */
import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcrypt';

const prisma = new PrismaClient();

// --- Coordonnées approximatives (Dakar) ---
const COORDS = {
  plateau: { lat: 14.671, lng: -17.438 },
  medina: { lat: 14.684, lng: -17.453 },
  mermoz: { lat: 14.704, lng: -17.476 },
  almadies: { lat: 14.744, lng: -17.523 },
  pikine: { lat: 14.755, lng: -17.396 },
  guediawaye: { lat: 14.77, lng: -17.406 },
  parcelles: { lat: 14.767, lng: -17.436 },
  rufisque: { lat: 14.716, lng: -17.274 },
  centre: { lat: 14.716, lng: -17.467 },
};

async function main(): Promise<void> {
  console.log('🌱 Seed ARSODE…');
  const passwordHash = await bcrypt.hash('Demo1234', 14);

  await seedSubcategories();
  await seedZones();
  await seedPickupPoints();
  const accounts = await seedAccounts(passwordHash);
  await seedListings(accounts);

  console.log('✅ Seed terminé.');
}

// ---------------------------------------------------------------------------
// Sous-catégories
// ---------------------------------------------------------------------------
async function seedSubcategories(): Promise<void> {
  const tree: Record<string, { name: string; slug: string }[]> = {
    electronique: [
      { name: 'Téléphones', slug: 'telephones' },
      { name: 'Ordinateurs', slug: 'ordinateurs' },
      { name: 'TV & Audio', slug: 'tv-audio' },
      { name: 'Accessoires', slug: 'accessoires-electro' },
    ],
    mode: [
      { name: 'Femmes', slug: 'femmes' },
      { name: 'Hommes', slug: 'hommes' },
      { name: 'Enfants', slug: 'enfants' },
      { name: 'Chaussures', slug: 'chaussures' },
    ],
    maison: [
      { name: 'Meubles', slug: 'meubles' },
      { name: 'Décoration', slug: 'decoration' },
      { name: 'Électroménager', slug: 'electromenager' },
    ],
    vehicules: [
      { name: 'Voitures', slug: 'voitures' },
      { name: 'Motos', slug: 'motos' },
      { name: 'Pièces & Accessoires', slug: 'pieces' },
    ],
  };

  for (const [parentSlug, children] of Object.entries(tree)) {
    const parent = await prisma.category.findFirst({ where: { slug: parentSlug, parentId: null } });
    if (!parent) continue;
    let pos = 1;
    for (const child of children) {
      await prisma.category.upsert({
        where: { parentId_slug: { parentId: parent.id, slug: child.slug } },
        update: {},
        create: { parentId: parent.id, name: child.name, slug: child.slug, position: pos++ },
      });
    }
  }
  console.log('  • sous-catégories OK');
}

// ---------------------------------------------------------------------------
// Zones de livraison (polygones PostGIS)
// ---------------------------------------------------------------------------
async function seedZones(): Promise<void> {
  const zones = [
    { name: 'Plateau', c: COORDS.plateau, base: 500, perKm: 150 },
    { name: 'Médina', c: COORDS.medina, base: 500, perKm: 150 },
    { name: 'Mermoz', c: COORDS.mermoz, base: 600, perKm: 150 },
    { name: 'Almadies', c: COORDS.almadies, base: 800, perKm: 180 },
    { name: 'Pikine', c: COORDS.pikine, base: 700, perKm: 170 },
    { name: 'Guédiawaye', c: COORDS.guediawaye, base: 700, perKm: 170 },
    { name: 'Parcelles Assainies', c: COORDS.parcelles, base: 700, perKm: 170 },
    { name: 'Rufisque', c: COORDS.rufisque, base: 1200, perKm: 200 },
  ];

  for (const z of zones) {
    const existing = await prisma.deliveryZone.findFirst({ where: { name: z.name } });
    const id =
      existing?.id ??
      (
        await prisma.deliveryZone.create({
          data: { name: z.name, city: 'Dakar', baseFee: BigInt(z.base), perKmFee: BigInt(z.perKm) },
        })
      ).id;

    const d = 0.02;
    const { lat, lng } = z.c;
    const wkt = `POLYGON((${lng - d} ${lat - d}, ${lng + d} ${lat - d}, ${lng + d} ${lat + d}, ${lng - d} ${lat + d}, ${lng - d} ${lat - d}))`;
    await prisma.$executeRawUnsafe(
      `UPDATE delivery_zones SET area = ST_GeogFromText($1) WHERE id = $2::uuid`,
      wkt,
      id,
    );
  }
  console.log('  • zones de livraison OK');
}

// ---------------------------------------------------------------------------
// Points relais
// ---------------------------------------------------------------------------
async function seedPickupPoints(): Promise<void> {
  const points = [
    { name: 'Relais ARSODE Plateau', address: 'Avenue Pompidou, Plateau', c: COORDS.plateau },
    { name: 'Relais ARSODE Mermoz', address: 'Route de Ouakam, Mermoz', c: COORDS.mermoz },
    { name: 'Relais ARSODE Pikine', address: 'Marché Zinc, Pikine', c: COORDS.pikine },
  ];
  // pickup_points.location est NOT NULL (geography) : insertion intégrale en SQL,
  // idempotente via WHERE NOT EXISTS.
  for (const p of points) {
    await prisma.$executeRawUnsafe(
      `INSERT INTO pickup_points (name, address, city, location, is_active)
       SELECT $1, $2, 'Dakar', ST_SetSRID(ST_MakePoint($3, $4), 4326)::geography, true
       WHERE NOT EXISTS (SELECT 1 FROM pickup_points WHERE name = $1)`,
      p.name,
      p.address,
      p.c.lng,
      p.c.lat,
    );
  }
  console.log('  • points relais OK');
}

// ---------------------------------------------------------------------------
// Comptes démo (les personas du cahier des charges)
// ---------------------------------------------------------------------------
interface DemoAccounts {
  buyer: string;
  seller: string;
  pro: string;
  courier: string;
  shopId: string;
}

async function seedAccounts(passwordHash: string): Promise<DemoAccounts> {
  // Acheteur — Ibrahima
  const buyer = await upsertUser({
    email: 'ibrahima.demo@arsode.sn',
    phone: '+221770000001',
    passwordHash,
    accountType: 'buyer',
    displayName: 'Ibrahima D.',
    city: 'Dakar',
  });
  await ensureAddress(buyer.id, COORDS.almadies);

  // Vendeuse particulière — Mariama
  const seller = await upsertUser({
    email: 'mariama.demo@arsode.sn',
    phone: '+221770000002',
    passwordHash,
    accountType: 'individual_seller',
    displayName: 'Mariama S.',
    city: 'Pikine',
  });
  await ensureSeller(seller.id);

  // Commerçant pro — Ousmane + boutique
  const pro = await upsertUser({
    email: 'ousmane.demo@arsode.sn',
    phone: '+221770000003',
    passwordHash,
    accountType: 'pro_shop',
    displayName: 'Ousmane N.',
    city: 'Dakar',
  });
  await ensureSeller(pro.id);
  const shop = await prisma.shop.upsert({
    where: { ownerId: pro.id },
    update: {},
    create: {
      ownerId: pro.id,
      name: 'Électro Médina',
      slug: 'electro-medina',
      description: 'Smartphones, ordinateurs et accessoires — Médina, Dakar.',
      isVerified: true,
    },
  });
  await setPoint('shops', 'location', shop.id, COORDS.medina.lat, COORDS.medina.lng);
  await ensureProSubscription(pro.id);

  // Livreur — Moussa
  const courier = await upsertUser({
    email: 'moussa.demo@arsode.sn',
    phone: '+221770000004',
    passwordHash,
    accountType: 'buyer',
    displayName: 'Moussa F.',
    city: 'Dakar',
    isCourier: true,
  });
  await prisma.courierProfile.upsert({
    where: { userId: courier.id },
    update: { isAvailable: true },
    create: { userId: courier.id, vehicleType: 'moto', isAvailable: true },
  });
  await setPoint('courier_profiles', 'current_location', courier.id, COORDS.centre.lat, COORDS.centre.lng, 'user_id');

  // Administrateur
  await upsertUser({
    email: 'admin@arsode.sn',
    phone: '+221770000000',
    passwordHash,
    accountType: 'buyer',
    displayName: 'Admin ARSODE',
    city: 'Dakar',
    staffRole: 'admin',
  });

  console.log('  • comptes démo OK (mot de passe : Demo1234)');
  return { buyer: buyer.id, seller: seller.id, pro: pro.id, courier: courier.id, shopId: shop.id };
}

// ---------------------------------------------------------------------------
// Annonces démo (pour la recherche / géo)
// ---------------------------------------------------------------------------
async function seedListings(acc: DemoAccounts): Promise<void> {
  const proCount = await prisma.listing.count({ where: { sellerId: acc.pro } });
  const sellerCount = await prisma.listing.count({ where: { sellerId: acc.seller } });

  const telephones = await prisma.category.findFirst({ where: { slug: 'telephones' } });
  const femmes = await prisma.category.findFirst({ where: { slug: 'femmes' } });

  if (proCount === 0 && telephones) {
    await createListing({
      sellerId: acc.pro,
      shopId: acc.shopId,
      categoryId: telephones.id,
      title: 'iPhone 13 128 Go reconditionné',
      price: 185000,
      condition: 'like_new',
      city: 'Dakar',
      district: 'Médina',
      c: COORDS.medina,
      images: ['https://picsum.photos/seed/iphone13/800/800'],
    });
    await createListing({
      sellerId: acc.pro,
      shopId: acc.shopId,
      categoryId: telephones.id,
      title: 'Samsung Galaxy A54 neuf sous blister',
      price: 145000,
      condition: 'new',
      city: 'Dakar',
      district: 'Médina',
      c: COORDS.medina,
      images: ['https://picsum.photos/seed/galaxya54/800/800'],
    });
  }

  if (sellerCount === 0 && femmes) {
    await createListing({
      sellerId: acc.seller,
      categoryId: femmes.id,
      title: 'Robe en wax neuve — taille M',
      price: 12000,
      condition: 'new',
      city: 'Pikine',
      district: 'Pikine',
      c: COORDS.pikine,
      images: ['https://picsum.photos/seed/wax/800/800'],
    });
    await createListing({
      sellerId: acc.seller,
      categoryId: femmes.id,
      title: 'Sac à main en cuir — bon état',
      price: 8000,
      condition: 'good',
      city: 'Pikine',
      district: 'Pikine',
      c: COORDS.pikine,
      images: ['https://picsum.photos/seed/sac/800/800'],
    });
  }
  console.log('  • annonces démo OK');
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
async function upsertUser(input: {
  email: string;
  phone: string;
  passwordHash: string;
  accountType: 'buyer' | 'individual_seller' | 'pro_shop';
  displayName: string;
  city: string;
  isCourier?: boolean;
  staffRole?: 'admin' | 'moderator' | 'support';
}) {
  return prisma.user.upsert({
    where: { email: input.email },
    update: {},
    create: {
      email: input.email,
      phone: input.phone,
      passwordHash: input.passwordHash,
      accountType: input.accountType,
      status: 'active',
      phoneVerifiedAt: new Date(),
      isCourier: input.isCourier ?? false,
      staffRole: input.staffRole ?? null,
      profile: { create: { displayName: input.displayName, city: input.city } },
      wallet: { create: {} },
      notificationPreferences: { create: {} },
    },
  });
}

async function ensureSeller(userId: string): Promise<void> {
  await prisma.sellerProfile.upsert({ where: { userId }, update: {}, create: { userId } });
  await prisma.sellerStats.upsert({ where: { userId }, update: {}, create: { userId } });
}

async function ensureProSubscription(userId: string): Promise<void> {
  const existing = await prisma.subscription.findFirst({
    where: { userId, status: { in: ['active', 'trialing'] } },
  });
  if (existing) return;
  const plan = await prisma.subscriptionPlan.findUnique({ where: { tier: 'pro' } });
  if (!plan) return;
  await prisma.subscription.create({
    data: { userId, planId: plan.id, status: 'active', cycle: 'monthly' },
  });
}

async function ensureAddress(userId: string, c: { lat: number; lng: number }): Promise<void> {
  const existing = await prisma.address.findFirst({ where: { userId } });
  if (existing) return;
  const created = await prisma.address.create({
    data: { userId, label: 'Domicile', recipient: 'Démo', phone: '+221770000001', city: 'Dakar', isDefault: true },
  });
  await setPoint('addresses', 'location', created.id, c.lat, c.lng);
}

async function createListing(input: {
  sellerId: string;
  shopId?: string;
  categoryId: string;
  title: string;
  price: number;
  condition: 'new' | 'like_new' | 'good' | 'acceptable';
  city: string;
  district: string;
  c: { lat: number; lng: number };
  images: string[];
}): Promise<void> {
  const now = new Date();
  const listing = await prisma.listing.create({
    data: {
      sellerId: input.sellerId,
      shopId: input.shopId ?? null,
      categoryId: input.categoryId,
      title: input.title,
      price: BigInt(input.price),
      condition: input.condition,
      status: 'active',
      city: input.city,
      district: input.district,
      allowsDelivery: true,
      allowsPickup: true,
      publishedAt: now,
      expiresAt: new Date(now.getTime() + 60 * 86_400_000),
      images: { create: input.images.map((url, i) => ({ url, position: i })) },
    },
  });
  await setPoint('listings', 'location', listing.id, input.c.lat, input.c.lng);
}

/** Écrit une colonne geography (Point) via SQL brut. */
async function setPoint(
  table: string,
  column: string,
  id: string,
  lat: number,
  lng: number,
  keyCol = 'id',
): Promise<void> {
  await prisma.$executeRawUnsafe(
    `UPDATE ${table} SET ${column} = ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography WHERE ${keyCol} = $3::uuid`,
    lng,
    lat,
    id,
  );
}

main()
  .catch((e) => {
    console.error('❌ Seed échoué :', e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
