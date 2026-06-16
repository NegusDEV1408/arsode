# ARSODE — Le marketplace sénégalais

Monorepo regroupant les trois surfaces de la plateforme, assemblé à partir des
briques construites jusqu'ici. Montants en **FCFA (XOF)**, entiers. Cible backend
PostgreSQL 15+ avec PostGIS.

```
arsode/
├── backend/      API NestJS + Prisma (auth, listings, orders/escrow, delivery,
│                 messaging, admin, wallet, addresses) + tests + OpenAPI
├── mobile/       App React Native / Expo (9 écrans, design system, fr/wo)
└── admin-web/    Back-office Next.js (dashboard, modération, litiges, users)
```

## Ordre de mise en route

1. **Backend** — `cd backend`
   - `cp .env.example .env` puis renseigner la base et les secrets
   - `npm install`
   - `npm run prisma:generate`
   - `npm run prisma:deploy` (applique la migration `init`)
   - `npx prisma db seed` (zones Dakar, catégories, comptes démo — mdp `Demo1234`)
   - `npm run start:dev` → API sur `http://localhost:3000/api/v1`, Swagger sur `/docs`
   - `npm test` pour la suite (auth/orders/delivery/messaging partiellement couverts)

2. **Mobile** — `cd mobile`
   - `npm install`
   - régler l'URL de l'API dans `src/lib/config.ts`
   - `npm start` (Expo)

3. **Admin** — `cd admin-web`
   - `cp .env.example .env.local` (URL de l'API)
   - `npm install && npm run dev` → `http://localhost:3001`

## Documentation par module

Chaque surface embarque ses README :
`backend/README_API.md`, `README_AUTH.md`, `README_LISTINGS.md`, `README_ORDERS.md`,
`README_DELIVERY.md`, `README_MESSAGING.md`, `README_TESTS.md`,
`backend/prisma/PRISMA_README.md` et `SCHEMA_README.md`,
`mobile/README_MOBILE.md`, `admin-web/README_ADMIN.md`.

## Parcours fonctionnel central (traversable de bout en bout)

compte → annonce → recherche géo → discussion / négociation par offres →
achat protégé (escrow) → livraison suivie → libération des fonds,
avec modération et arbitrage côté admin.

## Note d'honnêteté

C'est l'**ossature réelle + les modules réellement écrits**, pas une application
finie et déployable d'un clic. Voir la section « ce qu'il reste » dans la
conversation : exécution/tests à finaliser, branchements paiement/SMS/upload/KYC
réels, modules métier restants (favoris, push, abonnements/boosts…), écrans
mobiles restants (suivi carte, portefeuille, espace livreur…) et infra (Redis,
CI/CD, conformité RGPD/CDP).
