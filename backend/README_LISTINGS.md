# ARSODE — Module `listings` (NestJS)

Catalogue complet : CRUD d'annonces, brouillons, publication avec contrôle des limites de plan, et **recherche géolocalisée PostGIS** avec filtres dynamiques et mise en avant des annonces boostées.

## Endpoints

| Méthode & route | Public | Description |
|---|---|---|
| `GET /api/v1/listings/search` | ✅ | Recherche + filtres + géo + tri + pagination |
| `GET /api/v1/listings/:id` | ✅ | Détail d'une annonce (incrémente les vues) |
| `GET /api/v1/listings/mine` | 🔒 | Mes annonces (filtre `?status=`) |
| `POST /api/v1/listings` | 🔒 | Créer (brouillon ou publication immédiate) |
| `PATCH /api/v1/listings/:id` | 🔒 | Modifier (remplace les images si fournies) |
| `POST /api/v1/listings/:id/publish` | 🔒 | Publier (durée 30/60/90 j) |
| `POST /api/v1/listings/:id/unpublish` | 🔒 | Repasser en brouillon |
| `DELETE /api/v1/listings/:id` | 🔒 | Archiver (soft delete) |
| `GET /api/v1/categories` | ✅ | Arborescence des catégories |

## Recherche — paramètres (`GET /listings/search`)

```
q            texte (recherche dans le titre ; fallback de Algolia)
categoryId   uuid — inclut automatiquement TOUTES les sous-catégories
priceMin     entier FCFA
priceMax     entier FCFA
condition    new,like_new,good,acceptable (séparés par des virgules)
sellerType   individual | pro | verified
delivery     true  (livraison disponible)
pickup       true  (retrait en main propre)
city         texte
lat,lng      position de l'utilisateur (les deux ensemble)
radiusKm     rayon (défaut 10, max 200) — actif si lat/lng fournis
sort         relevance | price_asc | price_desc | recent | popular | rating
page,limit   pagination (limit max 50, défaut 20)
```

Exemple — articles « comme neuf » à moins de 50 000 FCFA dans un rayon de 5 km autour de Mermoz, livraison possible :

```
GET /api/v1/listings/search?lat=14.704&lng=-17.476&radiusKm=5&priceMax=50000&condition=like_new,new&delivery=true&sort=relevance
```

Chaque résultat renvoie `distanceKm`, l'image principale, le résumé vendeur (note, badge vérifié) et `isBoosted`.

## La recherche géo, concrètement

Le service compose une requête SQL **paramétrée** (`Prisma.sql`, jamais de concaténation de chaînes) qui s'appuie sur PostGIS :

- **Filtre rayon** : `ST_DWithin(l.location, ST_MakePoint(lng,lat)::geography, rayon_m)` — utilise l'index GIST.
- **Distance** : `ST_Distance(...)` renvoyée en km dans chaque résultat.
- **Sous-catégories** : CTE récursive — sélectionner « Électronique » ramène aussi « Téléphones », « Samsung », etc.
- **Classement** : les annonces avec un boost actif remontent **toujours** en tête (monétisation), puis le tri demandé. En mode `relevance` : similarité `pg_trgm` si recherche texte, sinon distance croissante si géo, sinon les plus récentes.

Les colonnes `geography` ne sont pas exposées par Prisma : l'écriture du point (`setLocation`) et la lecture des coordonnées du détail passent par `$executeRaw` / `$queryRaw`.

## Règles métier appliquées

- Publier exige un profil vendeur (`accountType ≠ buyer`) → sinon 403.
- **Limite de plan** vérifiée à la publication : le nombre d'annonces actives est comparé à `subscription_plans.max_active_listings` (Free = 5, Starter = 20, Pro/Business = illimité). Plan absent → Free par défaut.
- Publication sous une boutique pro : propriété de la boutique vérifiée.
- Suppression = **archivage** (les commandes référencent l'annonce en FK `RESTRICT`).
- Prix en `BigInt` (FCFA) sérialisés en string dans les réponses.

## Dépendances / à suivre

- **Algolia** : moteur de recherche primaire en production ; ce module fournit le fallback SQL (titre + trigram). Brancher la synchro d'index sur les events create/update/delete.
- **Favoris** (cœur animé) et **suivi vendeur** : module `engagement` à venir (la table `favorites` maintient `favorite_count`).
- **Boosts** : la création/paiement d'un boost relève de la monétisation ; ici on en tient compte uniquement dans le classement.
- **Modération IA** : à la création, brancher la détection de fraude (`fraud_flags`) et la validation des photos avant passage en `active` (statut `pending_review`).
