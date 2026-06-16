# ARSODE — Prisma : mise en route

`schema.prisma` (59 modèles, 37 enums) + migration initiale, fidèles au schéma SQL canonique.

## Arborescence

```
prisma/
├── schema.prisma
└── migrations/
    ├── migration_lock.toml
    └── 20260616090000_init/
        └── migration.sql      ← DDL complet (tables, PostGIS, index spéciaux, triggers, seed)
```

## 1. Prérequis

```bash
npm i -D prisma
npm i @prisma/client
```

`.env` :

```
DATABASE_URL="postgresql://user:pass@host:5432/arsode?schema=public"
```

PostgreSQL 15+ avec **PostGIS** disponible (l'init l'active via `CREATE EXTENSION`).

## 2. Deux scénarios de démarrage

### a) Base neuve — Prisma provisionne tout
```bash
npx prisma migrate deploy      # exécute migration.sql : tables + géo + triggers + seed
npx prisma generate            # génère le client TypeScript
```

### b) Base déjà créée depuis `arsode_schema.sql` — on baseline
La migration initiale **est** ce même DDL : il ne faut donc pas la rejouer, juste la marquer appliquée.
```bash
npx prisma migrate resolve --applied 20260616090000_init
npx prisma generate
```

Vérifier l'absence de dérive ensuite :
```bash
npx prisma migrate status
```

## 3. Pourquoi la migration initiale n'est pas auto-générée par Prisma

Prisma ne sait pas exprimer : colonnes `geography`/`tsvector`/`inet`, index **GIST**/**GIN**, index **partiels** (`WHERE …`), et **triggers**. On a donc fait l'inverse du flux par défaut : le DDL SQL (qu'on maîtrise et qui est validé) **est** la migration initiale, et `schema.prisma` est aligné dessus pour le typage et les requêtes courantes.

Ces objets « hors-Prisma » sont listés explicitement — Prisma les **ignore** et ne tente jamais de les supprimer :
- index GIST sur toutes les colonnes `geography` ;
- index GIN sur `listings.search_vector` et `listings.title` (trigram) ;
- index partiels (annonces actives, livreurs dispo, escrows en attente, signalements ouverts…) ;
- triggers `updated_at` sur toutes les tables ;
- données de seed (plans d'abonnement, catégories racines).

## 4. Conséquence pratique : modifier le schéma plus tard

Pour toute migration future qui touche une table portant un de ces objets, **ne jamais** laisser `migrate dev` régénérer aveuglément :

```bash
npx prisma migrate dev --create-only   # génère le SQL SANS l'appliquer
# → éditer le migration.sql : ré-ajouter/adapter index géo, partiels, triggers si besoin
npx prisma migrate dev                  # applique après relecture
```

## 5. Requêter le géospatial (colonnes Unsupported)

Les champs `geography` existent dans les modèles mais ne sont pas exposés par le client typé. On les manipule en SQL brut :

```ts
// Annonces actives dans un rayon de 5 km autour d'un point (lat/lng)
const radiusMeters = 5000;
const listings = await prisma.$queryRaw`
  SELECT id, title, price,
         ST_Distance(location, ST_MakePoint(${lng}, ${lat})::geography) AS distance_m
  FROM listings
  WHERE status = 'active'
    AND ST_DWithin(location, ST_MakePoint(${lng}, ${lat})::geography, ${radiusMeters})
  ORDER BY distance_m ASC
  LIMIT 20;
`;

// Écrire une position
await prisma.$executeRaw`
  UPDATE listings SET location = ST_MakePoint(${lng}, ${lat})::geography
  WHERE id = ${listingId}::uuid;
`;
```

## 6. Notes de typage

- Les montants FCFA sont des `BigInt` côté client → sérialiser en string pour le JSON d'API (`amount.toString()`), ou configurer un sérialiseur global.
- Les `Decimal` (notes, taux de commission) utilisent `Prisma.Decimal` — ne pas les convertir en `number` pour l'argent/les taux.
- `searchVector` (tsvector) reste alimenté côté SQL ; brancher Algolia comme moteur primaire et garder ce champ en secours.

## 7. Seed applicatif (au-delà des données de référence)

L'init insère déjà les 4 plans et 9 catégories racines. Pour le reste (sous-catégories, comptes de démo, zones de livraison Dakar), crée `prisma/seed.ts` et :

```json
// package.json
"prisma": { "seed": "ts-node prisma/seed.ts" }
```
```bash
npx prisma db seed
```

---

*Prochaine brique logique : la spec API REST (OpenAPI) ou le module NestJS `auth` complet, qui consomment directement ce client Prisma.*
