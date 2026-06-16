# ARSODE — Schéma de base de données (v1.0)

Socle PostgreSQL de production pour le marketplace ARSODE. Couvre l'intégralité du MVP (Phase 1) et les fondations des Phases 2-3 (Live Shopping, abonnements, gamification, BNPL).

**59 tables · 37 types énumérés · 61 index · PostgreSQL 15+**

---

## 1. Démarrage rapide

```bash
# Base + extensions (PostGIS requis)
createdb arsode
psql -d arsode -f arsode_schema.sql
```

Le script est **idempotent sur les extensions** (`IF NOT EXISTS`) mais pas sur les tables — il s'exécute sur une base vierge. Pour un environnement existant, passez par des migrations (voir §6).

Extensions requises : `pgcrypto`, `citext`, `pg_trgm`, `postgis`. Sur un Postgres managé (Railway, Render, Supabase, RDS), vérifiez que PostGIS est disponible — c'est le cas chez la plupart, parfois à activer dans la console.

---

## 2. Conventions transversales

| Sujet | Décision | Pourquoi |
|---|---|---|
| Clés primaires | `UUID` (`gen_random_uuid()`) | Pas d'énumération devinable des ressources (sécurité), génération côté client possible, fusion multi-sources facile. |
| Montants | `BIGINT` en **FCFA entiers** | Le franc CFA n'a pas de sous-unité en pratique. Zéro arithmétique flottante sur l'argent. |
| Horodatage | `timestamptz` (UTC) | Conversion fuseau côté app. Cohérent à l'échelle régionale (extension Mali, CI…). |
| `created_at` / `updated_at` | Sur toute table muable, `updated_at` géré par **trigger automatique** | Pas de mise à jour manuelle oubliée. |
| Suppression compte | **Soft delete** (`users.deleted_at`) + anonymisation | Conformité RGPD / CDP Sénégal **sans** détruire l'historique financier (obligation comptable). |
| Géolocalisation | `GEOGRAPHY(POINT, 4326)` + index GIST | Recherche « dans un rayon de X km », suivi livreur temps réel. |
| Recherche | Algolia en primaire ; `tsvector` + `pg_trgm` en **fallback** | Résilience si Algolia indisponible, et recherche locale en mode dégradé. |

---

## 3. Cartographie des domaines

Le schéma est organisé en 14 domaines fonctionnels alignés sur les modules NestJS (`auth`, `users`, `listings`, `orders`, `payments`, `delivery`, `messages`, `live`, etc.) :

1. **Identité & profils** — `users` (auth de base), `user_profiles` (public), `seller_profiles`, `shops`, `courier_profiles`, `kyc_verifications`, `addresses`, `user_oauth_accounts`, `refresh_tokens`, `otp_codes`.
2. **Catalogue** — `categories` (hiérarchique), `listings`, `listing_images`, `listing_variants`, `promo_codes`.
3. **Engagement** — `favorites`, `wishlists`/`wishlist_items`, `follows`, `saved_searches`.
4. **Messagerie** — `conversations`, `messages`, `offers`, `blocks`.
5. **Commerce** — `carts`/`cart_items`, `order_groups`, `orders`, `order_items`.
6. **Paiements** — `payments`, `escrow_holds`, `wallets`, `wallet_transactions`, `payouts`, `invoices`.
7. **Livraison** — `delivery_zones`, `pickup_points`, `deliveries`, `delivery_tracking_events`.
8. **Avis** — `reviews`.
9. **Live Shopping** — `live_sessions`, `live_products`, `live_messages`.
10. **Abonnements & monétisation** — `subscription_plans`, `subscriptions`, `boosts`, `referrals`.
11. **Gamification** — `seller_stats`, `points_transactions`, `challenges`, `user_challenges`.
12. **Confiance & sécurité** — `reports`, `fraud_flags`, `moderation_actions`.
13. **Notifications** — `notifications`, `notification_preferences`.
14. **Système & admin** — `banned_keywords`, `app_settings`, `audit_logs`.

---

## 4. Décisions structurantes (à connaître avant de coder le backend)

### Un seul compte, plusieurs casquettes
`users` porte l'identité d'authentification. **Tout le monde peut acheter.** Vendre dépend de `account_type` (`buyer` → `individual_seller` → `pro_shop`). Le back-office utilise `staff_role`. La livraison est un drapeau `is_courier`. Cela évite la duplication de comptes quand Mariama achète *et* vend.

### Commande multi-vendeurs → escrow par vendeur
Le panier est multi-vendeurs, mais un vendeur ne doit être payé que pour *sa* part, après confirmation de *sa* livraison. D'où la hiérarchie :

```
order_group  (1 checkout = 1 paiement)
  └── orders          (1 par vendeur — porte la commission, le net vendeur, le statut)
        ├── order_items  (lignes, prix figés au moment de l'achat)
        └── escrow_hold  (fonds bloqués → libérés/remboursés indépendamment)
```

`payments` se rattache à l'`order_group` (un seul débit Mobile Money). `escrow_holds` se rattache à chaque `order` (libération à J+livraison, fenêtre de contestation 48h, remboursement auto à 72h non résolu).

### Le wallet est un grand livre, pas un simple solde
`wallets.balance` est un cache. La **source de vérité** est `wallet_transactions` (chaque crédit/débit avec `balance_after` pour audit). On peut recalculer et réconcilier le solde à tout moment — indispensable pour de l'argent réel.

### Prix figés sur les commandes
`order_items` copie `title` et `unit_price` à l'achat. Si le vendeur change son prix ou supprime l'annonce après-coup, la commande reste fidèle à ce qui a été acheté (FK en `RESTRICT`/`SET NULL`, jamais de cascade destructrice sur le financier).

### Réputation pré-agrégée
`rating_avg`, `rating_count`, `sales_count`, `trust_score` sont stockés (pas calculés à la volée) et rafraîchis par triggers ou jobs BullMQ après chaque avis/vente. Lecture instantanée sur les fiches produit (critique en 3G).

---

## 5. Index & performance

- Index partiels là où ça compte : `listings(status, published_at) WHERE status='active'`, livreurs disponibles, escrows en attente, signalements ouverts — on n'indexe que les lignes réellement requêtées.
- Index GIST sur toutes les colonnes `GEOGRAPHY` (recherche par rayon, livreurs proches).
- `GIN` sur `search_vector` + `gin_trgm_ops` sur `listings.title` pour le fallback de recherche.
- Pagination prévue en infinite scroll (20/page) : les index `(..., created_at DESC)` couvrent les tris du feed et des historiques.

---

## 6. Pour aller vers le backend NestJS

Ce fichier `.sql` est la **source de vérité du modèle**, ORM-agnostique. Deux chemins selon votre choix :

- **Prisma** (recommandé avec NestJS) : je peux générer le `schema.prisma` correspondant + le premier jeu de migrations. Prisma gère mal PostGIS nativement → on garde les colonnes `geography` en `Unsupported("geography")` et on requête le géospatial en SQL brut.
- **TypeORM** : entités décorées + migration initiale.

Ne **jamais** modifier le schéma directement en production : tout passe par des migrations versionnées (`prisma migrate` ou `typeorm migration`).

---

## 7. Points laissés à la couche applicative (volontairement)

Certaines règles vivent mieux dans le code/queues que dans le schéma :

- Génération des `order_number` / `invoice_number` (format `ARS-2026-000123`).
- Chiffrement AES-256 des `messages.body` (chiffré avant insertion).
- Calcul du `trust_score` et passage de niveau vendeur (job BullMQ).
- Expiration des annonces (30/60/90 j), libération d'escrow à échéance (workers planifiés).
- Détection de fraude IA → écrit dans `fraud_flags`.
- Limites de plan (nb d'annonces actives selon `subscription_plans.max_active_listings`) → vérifiées à la publication.

---

## 8. Prochaines briques suggérées

1. **`schema.prisma` + migration initiale** (pour démarrer le code NestJS tout de suite).
2. **Spec API REST OpenAPI** des modules `auth` + `listings` + `orders`.
3. **Module backend `auth` complet** (JWT + refresh rotation + OTP SMS + OAuth) comme gabarit des autres modules.
4. **Diagramme ERD visuel** des domaines cœur (commerce + escrow).

*ARSODE — Acheter, Vendre, Prospérer.*
