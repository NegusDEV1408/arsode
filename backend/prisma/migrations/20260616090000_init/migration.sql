-- ============================================================================
--  ARSODE — Le Marketplace Sénégalais
--  Schéma de base de données PostgreSQL — v1.0 (MVP + bases Phase 2)
--  Société : Negus Agency
-- ----------------------------------------------------------------------------
--  Conventions
--    - Toutes les clés primaires sont des UUID (gen_random_uuid()).
--    - Tous les montants sont en FCFA (XOF), stockés en BIGINT (francs entiers,
--      pas de sous-unité — le centime n'a pas cours au Sénégal).
--    - Tous les timestamps sont en `timestamptz` (UTC en base, conversion côté app).
--    - `created_at` / `updated_at` sur toutes les tables muables (trigger auto).
--    - Suppression d'utilisateur = soft delete + anonymisation (RGPD / CDP Sénégal),
--      jamais de DELETE physique sur des données financières.
--    - Géolocalisation via PostGIS (recherche par rayon, livreurs temps réel).
--  Cible : PostgreSQL 15+.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 0. EXTENSIONS & UTILITAIRES
-- ---------------------------------------------------------------------------
CREATE EXTENSION IF NOT EXISTS pgcrypto;   -- gen_random_uuid()
CREATE EXTENSION IF NOT EXISTS citext;     -- emails insensibles à la casse
CREATE EXTENSION IF NOT EXISTS pg_trgm;    -- recherche floue (fallback Algolia)
CREATE EXTENSION IF NOT EXISTS postgis;    -- géolocalisation (Point, rayon)

-- Fonction générique : met à jour updated_at à chaque UPDATE.
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS trigger AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ---------------------------------------------------------------------------
-- 1. TYPES ÉNUMÉRÉS
-- ---------------------------------------------------------------------------
CREATE TYPE user_status        AS ENUM ('pending','active','suspended','banned','deleted');
CREATE TYPE account_type        AS ENUM ('buyer','individual_seller','pro_shop');
CREATE TYPE staff_role          AS ENUM ('admin','moderator','support');
CREATE TYPE app_language         AS ENUM ('fr','wo','en');
CREATE TYPE buyer_trust_level    AS ENUM ('new','confirmed','expert');
CREATE TYPE kyc_status           AS ENUM ('not_started','pending','verified','rejected');
CREATE TYPE oauth_provider       AS ENUM ('google','facebook','apple');
CREATE TYPE otp_purpose          AS ENUM ('phone_verification','password_reset','login_2fa');

CREATE TYPE listing_condition    AS ENUM ('new','like_new','good','acceptable');
CREATE TYPE listing_price_type   AS ENUM ('fixed','negotiable');
CREATE TYPE listing_status       AS ENUM ('draft','pending_review','active','reserved','sold','expired','rejected','archived');

CREATE TYPE order_group_status   AS ENUM ('pending','paid','partially_paid','cancelled','completed');
CREATE TYPE order_status         AS ENUM ('pending_payment','paid','confirmed','preparing','shipped','delivered','completed','cancelled','refunded','disputed');

CREATE TYPE payment_method       AS ENUM ('orange_money','wave','free_money','card','cash_on_delivery','wallet','bnpl');
CREATE TYPE payment_status       AS ENUM ('pending','processing','succeeded','failed','cancelled','refunded');
CREATE TYPE escrow_status        AS ENUM ('held','released','refunded','disputed');

CREATE TYPE wallet_tx_type       AS ENUM ('topup','sale','payout','refund','commission','boost','referral_reward','subscription','adjustment');
CREATE TYPE wallet_tx_direction  AS ENUM ('credit','debit');
CREATE TYPE payout_status        AS ENUM ('requested','processing','paid','failed','cancelled');
CREATE TYPE payout_destination   AS ENUM ('orange_money','wave','free_money','bank');

CREATE TYPE delivery_method      AS ENUM ('arsode_delivery','seller_delivery','pickup_in_person','pickup_point');
CREATE TYPE delivery_status      AS ENUM ('pending','assigned','preparing','collecting','in_transit','delivered','failed','returned');

CREATE TYPE message_type         AS ENUM ('text','image','audio','location','offer','system');
CREATE TYPE offer_status         AS ENUM ('pending','accepted','rejected','countered','expired','withdrawn');

CREATE TYPE review_direction     AS ENUM ('buyer_to_seller','seller_to_buyer');

CREATE TYPE live_status          AS ENUM ('scheduled','live','ended','cancelled');

CREATE TYPE subscription_tier    AS ENUM ('free','starter','pro','business');
CREATE TYPE subscription_status  AS ENUM ('active','trialing','past_due','cancelled','expired');
CREATE TYPE billing_cycle        AS ENUM ('monthly','annual');
CREATE TYPE boost_status         AS ENUM ('pending','active','expired','cancelled');

CREATE TYPE seller_level         AS ENUM ('beginner','bronze','silver','gold','platinum');
CREATE TYPE referral_status      AS ENUM ('pending','qualified','rewarded','expired');

CREATE TYPE report_target_type   AS ENUM ('listing','user','message','review','live_session');
CREATE TYPE report_status        AS ENUM ('open','reviewing','actioned','dismissed');
CREATE TYPE report_reason        AS ENUM ('fraud','prohibited_item','offensive','spam','counterfeit','wrong_category','other');
CREATE TYPE fraud_signal_type    AS ENUM ('price_anomaly','duplicate_image','copied_text','external_payment_request','artificial_urgency','adult_content','violence','counterfeit');

CREATE TYPE notification_type    AS ENUM (
  'new_offer','new_message','order_status','listing_expiring','flash_sale',
  'live_started','price_drop','review_received','payout_processed','system'
);

-- ===========================================================================
-- 2. IDENTITÉ & PROFILS
-- ===========================================================================

-- Compte de base : identité d'authentification. Tout le monde peut acheter ;
-- vendre nécessite account_type = individual_seller | pro_shop.
CREATE TABLE users (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email               CITEXT UNIQUE,
  phone               VARCHAR(20) UNIQUE,                 -- format E.164, ex: +221771234567
  password_hash       TEXT,                               -- bcrypt(14) ; NULL si OAuth pur
  account_type        account_type NOT NULL DEFAULT 'buyer',
  staff_role          staff_role,                         -- non NULL = membre back-office
  is_courier          BOOLEAN NOT NULL DEFAULT FALSE,
  status              user_status NOT NULL DEFAULT 'pending',
  email_verified_at   TIMESTAMPTZ,
  phone_verified_at   TIMESTAMPTZ,
  kyc_status          kyc_status NOT NULL DEFAULT 'not_started',
  last_login_at       TIMESTAMPTZ,
  deleted_at          TIMESTAMPTZ,                         -- soft delete (RGPD)
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_users_contact CHECK (email IS NOT NULL OR phone IS NOT NULL)
);
CREATE INDEX idx_users_status      ON users (status) WHERE deleted_at IS NULL;
CREATE INDEX idx_users_account_type ON users (account_type);

-- Comptes OAuth liés (Google / Facebook / Apple).
CREATE TABLE user_oauth_accounts (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id          UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider         oauth_provider NOT NULL,
  provider_user_id TEXT NOT NULL,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (provider, provider_user_id)
);
CREATE INDEX idx_oauth_user ON user_oauth_accounts (user_id);

-- Refresh tokens persistés pour rotation + révocation (le brief impose rotation 24h).
CREATE TABLE refresh_tokens (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash   TEXT NOT NULL,                 -- on ne stocke jamais le token en clair
  device_info  TEXT,
  ip_address   INET,
  expires_at   TIMESTAMPTZ NOT NULL,
  revoked_at   TIMESTAMPTZ,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_refresh_user ON refresh_tokens (user_id) WHERE revoked_at IS NULL;

-- Codes OTP SMS (vérification numéro, reset mot de passe).
CREATE TABLE otp_codes (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID REFERENCES users(id) ON DELETE CASCADE,
  phone       VARCHAR(20) NOT NULL,
  code_hash   TEXT NOT NULL,
  purpose     otp_purpose NOT NULL,
  attempts    SMALLINT NOT NULL DEFAULT 0,
  consumed_at TIMESTAMPTZ,
  expires_at  TIMESTAMPTZ NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_otp_phone_purpose ON otp_codes (phone, purpose) WHERE consumed_at IS NULL;

-- Profil public (commun à tous les utilisateurs).
CREATE TABLE user_profiles (
  user_id            UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  first_name         VARCHAR(80),
  last_name          VARCHAR(80),
  display_name       VARCHAR(60) NOT NULL,           -- pseudo affiché publiquement
  handle             CITEXT UNIQUE,                  -- arsode.sn/@handle
  avatar_url         TEXT,
  bio                TEXT,
  city               VARCHAR(80),
  date_of_birth      DATE,
  preferred_language app_language NOT NULL DEFAULT 'fr',
  buyer_trust_level  buyer_trust_level NOT NULL DEFAULT 'new',
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_profiles_handle ON user_profiles (handle);

-- Adresses de livraison sauvegardées.
CREATE TABLE addresses (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  label        VARCHAR(40) NOT NULL DEFAULT 'Domicile',  -- Domicile / Bureau / Autre
  recipient    VARCHAR(120) NOT NULL,
  phone        VARCHAR(20) NOT NULL,
  city         VARCHAR(80) NOT NULL,
  district     VARCHAR(120),                              -- quartier (Mermoz, Pikine…)
  details      TEXT,                                      -- indications complémentaires
  location     GEOGRAPHY(POINT, 4326),
  is_default   BOOLEAN NOT NULL DEFAULT FALSE,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_addresses_user ON addresses (user_id);

-- Profil vendeur (particulier) : agrégats de réputation (recalculés par triggers/jobs).
CREATE TABLE seller_profiles (
  user_id              UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  rating_avg           NUMERIC(2,1) NOT NULL DEFAULT 0.0,   -- 0.0 → 5.0
  rating_count         INTEGER NOT NULL DEFAULT 0,
  sales_count          INTEGER NOT NULL DEFAULT 0,
  response_rate        NUMERIC(4,3) NOT NULL DEFAULT 0.000, -- 0 → 1
  avg_response_minutes INTEGER,
  identity_verified    BOOLEAN NOT NULL DEFAULT FALSE,      -- ✓ via KYC
  phone_verified       BOOLEAN NOT NULL DEFAULT FALSE,
  trust_score          NUMERIC(5,2) NOT NULL DEFAULT 0.0,   -- score composite 0 → 100
  member_since         DATE NOT NULL DEFAULT CURRENT_DATE,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Boutique professionnelle (B2C).
CREATE TABLE shops (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id         UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE RESTRICT,
  name             VARCHAR(120) NOT NULL,
  slug             CITEXT UNIQUE NOT NULL,           -- arsode.sn/shop/electro-medina
  logo_url         TEXT,
  banner_url       TEXT,
  description      TEXT,
  physical_address TEXT,
  location         GEOGRAPHY(POINT, 4326),
  opening_hours    JSONB,                            -- { "mon": ["09:00","19:00"], ... }
  social_links     JSONB,                            -- { "instagram": "...", "whatsapp": "..." }
  rating_avg       NUMERIC(2,1) NOT NULL DEFAULT 0.0,
  rating_count     INTEGER NOT NULL DEFAULT 0,
  is_verified      BOOLEAN NOT NULL DEFAULT FALSE,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_shops_location ON shops USING GIST (location);

-- Profil livreur partenaire.
CREATE TABLE courier_profiles (
  user_id          UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  vehicle_type     VARCHAR(40) NOT NULL DEFAULT 'moto',  -- moto / pied / voiture
  license_plate    VARCHAR(20),
  is_available     BOOLEAN NOT NULL DEFAULT FALSE,
  current_location GEOGRAPHY(POINT, 4326),
  rating_avg       NUMERIC(2,1) NOT NULL DEFAULT 0.0,
  deliveries_count INTEGER NOT NULL DEFAULT 0,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_courier_available ON courier_profiles (is_available) WHERE is_available = TRUE;
CREATE INDEX idx_courier_location  ON courier_profiles USING GIST (current_location);

-- Dossiers de vérification d'identité (Smile Identity / Shufti Pro).
CREATE TABLE kyc_verifications (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider      VARCHAR(40) NOT NULL,                -- smile_identity / shufti_pro
  provider_ref  TEXT,
  status        kyc_status NOT NULL DEFAULT 'pending',
  document_type VARCHAR(40),                          -- cni / passport / permis
  result_data   JSONB,                                -- réponse brute du fournisseur
  reviewed_at   TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_kyc_user ON kyc_verifications (user_id);

-- ===========================================================================
-- 3. CATALOGUE
-- ===========================================================================

-- Catégories hiérarchiques (Électronique > Téléphones > Samsung).
CREATE TABLE categories (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  parent_id  UUID REFERENCES categories(id) ON DELETE CASCADE,
  name       VARCHAR(80) NOT NULL,
  slug       CITEXT NOT NULL,
  icon       VARCHAR(60),
  position   SMALLINT NOT NULL DEFAULT 0,
  is_active  BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (parent_id, slug)
);
CREATE INDEX idx_categories_parent ON categories (parent_id);

-- Annonce / produit. Appartient toujours à un vendeur (user) ; shop_id si publiée
-- sous une boutique pro.
CREATE TABLE listings (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id       UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  shop_id         UUID REFERENCES shops(id) ON DELETE SET NULL,
  category_id     UUID NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
  title           VARCHAR(140) NOT NULL,
  description     TEXT,
  price           BIGINT NOT NULL DEFAULT 0,            -- FCFA
  price_type      listing_price_type NOT NULL DEFAULT 'fixed',
  is_free         BOOLEAN NOT NULL DEFAULT FALSE,        -- don
  exchange_allowed BOOLEAN NOT NULL DEFAULT FALSE,
  condition       listing_condition NOT NULL DEFAULT 'good',
  status          listing_status NOT NULL DEFAULT 'draft',
  stock           INTEGER NOT NULL DEFAULT 1,            -- quantité (1 par défaut C2C)
  city            VARCHAR(80),
  district        VARCHAR(120),
  location        GEOGRAPHY(POINT, 4326),
  allows_delivery BOOLEAN NOT NULL DEFAULT FALSE,
  allows_pickup   BOOLEAN NOT NULL DEFAULT TRUE,
  view_count      INTEGER NOT NULL DEFAULT 0,
  favorite_count  INTEGER NOT NULL DEFAULT 0,
  search_vector   TSVECTOR,                              -- fallback recherche (Algolia primaire)
  published_at    TIMESTAMPTZ,
  expires_at      TIMESTAMPTZ,
  sold_at         TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_price_positive CHECK (price >= 0),
  CONSTRAINT chk_free_price CHECK (NOT is_free OR price = 0)
);
CREATE INDEX idx_listings_status_pub ON listings (status, published_at DESC) WHERE status = 'active';
CREATE INDEX idx_listings_seller     ON listings (seller_id);
CREATE INDEX idx_listings_shop       ON listings (shop_id);
CREATE INDEX idx_listings_category   ON listings (category_id);
CREATE INDEX idx_listings_location   ON listings USING GIST (location);
CREATE INDEX idx_listings_search     ON listings USING GIN (search_vector);
CREATE INDEX idx_listings_title_trgm ON listings USING GIN (title gin_trgm_ops);

-- Photos d'une annonce (ordonnées, drag & drop).
CREATE TABLE listing_images (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id  UUID NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  url         TEXT NOT NULL,                  -- Cloudinary
  position    SMALLINT NOT NULL DEFAULT 0,
  blurhash    VARCHAR(60),                    -- placeholder blur
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_image_position CHECK (position BETWEEN 0 AND 9)  -- max 10 photos
);
CREATE INDEX idx_listing_images ON listing_images (listing_id, position);

-- Variantes produit (boutique pro) : taille / couleur / modèle.
CREATE TABLE listing_variants (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id  UUID NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  sku         VARCHAR(60),
  attributes  JSONB NOT NULL,                 -- { "taille": "M", "couleur": "Rouge" }
  price       BIGINT NOT NULL,                -- FCFA (prix différencié)
  stock       INTEGER NOT NULL DEFAULT 0,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_variant_price CHECK (price >= 0)
);
CREATE INDEX idx_variants_listing ON listing_variants (listing_id);

-- Codes promo / réductions (flash sales).
CREATE TABLE promo_codes (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id         UUID REFERENCES shops(id) ON DELETE CASCADE,  -- NULL = promo plateforme
  code            CITEXT NOT NULL UNIQUE,
  discount_type   VARCHAR(10) NOT NULL DEFAULT 'percent',       -- percent / fixed
  discount_value  INTEGER NOT NULL,                             -- % ou FCFA
  min_order       BIGINT NOT NULL DEFAULT 0,
  max_uses        INTEGER,
  used_count      INTEGER NOT NULL DEFAULT 0,
  starts_at       TIMESTAMPTZ,
  ends_at         TIMESTAMPTZ,
  is_active       BOOLEAN NOT NULL DEFAULT TRUE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ===========================================================================
-- 4. ENGAGEMENT (favoris, listes, suivis, recherche)
-- ===========================================================================

CREATE TABLE favorites (
  user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  listing_id UUID NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, listing_id)
);
CREATE INDEX idx_favorites_listing ON favorites (listing_id);

CREATE TABLE wishlists (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name       VARCHAR(80) NOT NULL,            -- "Cadeaux Noël", "Pour la maison"
  is_shared  BOOLEAN NOT NULL DEFAULT FALSE,
  share_token VARCHAR(40) UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_wishlists_user ON wishlists (user_id);

CREATE TABLE wishlist_items (
  wishlist_id UUID NOT NULL REFERENCES wishlists(id) ON DELETE CASCADE,
  listing_id  UUID NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  added_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (wishlist_id, listing_id)
);

-- Suivre un vendeur (notifications nouvelles annonces / lives).
CREATE TABLE follows (
  follower_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  seller_id   UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (follower_id, seller_id),
  CONSTRAINT chk_no_self_follow CHECK (follower_id <> seller_id)
);
CREATE INDEX idx_follows_seller ON follows (seller_id);

-- Historique + recherches sauvegardées (alertes).
CREATE TABLE saved_searches (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  query        TEXT,
  filters      JSONB,                          -- { "category": "...", "price_max": 50000 }
  alert_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_saved_searches_user ON saved_searches (user_id);

-- ===========================================================================
-- 5. MESSAGERIE & OFFRES
-- ===========================================================================

-- Conversation 1-to-1, rattachée optionnellement à une annonce.
CREATE TABLE conversations (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id    UUID REFERENCES listings(id) ON DELETE SET NULL,
  buyer_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  seller_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  last_message_at TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_conv_distinct CHECK (buyer_id <> seller_id)
);
-- Une seule conversation par (annonce, acheteur, vendeur).
CREATE UNIQUE INDEX uq_conversation ON conversations (COALESCE(listing_id, '00000000-0000-0000-0000-000000000000'), buyer_id, seller_id);
CREATE INDEX idx_conv_buyer  ON conversations (buyer_id, last_message_at DESC);
CREATE INDEX idx_conv_seller ON conversations (seller_id, last_message_at DESC);

CREATE TABLE messages (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  sender_id       UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type            message_type NOT NULL DEFAULT 'text',
  body            TEXT,                          -- chiffré au repos (AES-256 côté app)
  attachment_url  TEXT,                          -- image / voice note
  metadata        JSONB,                         -- ex: { "lat":..., "lng":... } pour location
  read_at         TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_messages_conv ON messages (conversation_id, created_at DESC);

-- Offre de prix négociée dans le chat (bouton "Faire une offre").
CREATE TABLE offers (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  listing_id      UUID NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  from_user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  amount          BIGINT NOT NULL,               -- FCFA
  status          offer_status NOT NULL DEFAULT 'pending',
  parent_offer_id UUID REFERENCES offers(id) ON DELETE SET NULL,  -- contre-offre
  expires_at      TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_offer_amount CHECK (amount > 0)
);
CREATE INDEX idx_offers_conv ON offers (conversation_id);

-- Blocages d'utilisateurs.
CREATE TABLE blocks (
  blocker_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  blocked_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (blocker_id, blocked_id),
  CONSTRAINT chk_no_self_block CHECK (blocker_id <> blocked_id)
);

-- ===========================================================================
-- 6. COMMERCE (panier, commandes)
-- ===========================================================================

-- Panier persistant (1 par utilisateur, multi-vendeurs).
CREATE TABLE carts (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE cart_items (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cart_id     UUID NOT NULL REFERENCES carts(id) ON DELETE CASCADE,
  listing_id  UUID NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  variant_id  UUID REFERENCES listing_variants(id) ON DELETE SET NULL,
  quantity    INTEGER NOT NULL DEFAULT 1,
  added_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (cart_id, listing_id, variant_id),
  CONSTRAINT chk_qty_positive CHECK (quantity > 0)
);
CREATE INDEX idx_cart_items_cart ON cart_items (cart_id);

-- Un checkout = un order_group (un seul paiement) regroupant N commandes,
-- une par vendeur. L'escrow et le règlement se font au niveau de chaque commande.
CREATE TABLE order_groups (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  buyer_id      UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  status        order_group_status NOT NULL DEFAULT 'pending',
  subtotal      BIGINT NOT NULL DEFAULT 0,
  delivery_fee  BIGINT NOT NULL DEFAULT 0,
  discount      BIGINT NOT NULL DEFAULT 0,
  total         BIGINT NOT NULL DEFAULT 0,
  promo_code_id UUID REFERENCES promo_codes(id) ON DELETE SET NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_order_groups_buyer ON order_groups (buyer_id, created_at DESC);

CREATE TABLE orders (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_group_id  UUID NOT NULL REFERENCES order_groups(id) ON DELETE RESTRICT,
  order_number    VARCHAR(20) NOT NULL UNIQUE,         -- ex: ARS-2026-000123 (généré app)
  buyer_id        UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  seller_id       UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  shop_id         UUID REFERENCES shops(id) ON DELETE SET NULL,
  status          order_status NOT NULL DEFAULT 'pending_payment',
  delivery_method delivery_method NOT NULL,
  address_id      UUID REFERENCES addresses(id) ON DELETE SET NULL,
  subtotal        BIGINT NOT NULL DEFAULT 0,
  delivery_fee    BIGINT NOT NULL DEFAULT 0,
  commission      BIGINT NOT NULL DEFAULT 0,           -- prélèvement plateforme
  seller_payout   BIGINT NOT NULL DEFAULT 0,           -- net vendeur = subtotal - commission
  total           BIGINT NOT NULL DEFAULT 0,
  delivery_slot   VARCHAR(20),                          -- matin / apres_midi / urgent
  confirmed_at    TIMESTAMPTZ,
  delivered_at    TIMESTAMPTZ,
  completed_at    TIMESTAMPTZ,
  cancelled_at    TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_orders_group  ON orders (order_group_id);
CREATE INDEX idx_orders_buyer  ON orders (buyer_id, created_at DESC);
CREATE INDEX idx_orders_seller ON orders (seller_id, created_at DESC);
CREATE INDEX idx_orders_status ON orders (status);

CREATE TABLE order_items (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id    UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  listing_id  UUID NOT NULL REFERENCES listings(id) ON DELETE RESTRICT,
  variant_id  UUID REFERENCES listing_variants(id) ON DELETE SET NULL,
  title       VARCHAR(140) NOT NULL,           -- snapshot au moment de l'achat
  unit_price  BIGINT NOT NULL,                 -- snapshot FCFA
  quantity    INTEGER NOT NULL DEFAULT 1,
  CONSTRAINT chk_oi_qty CHECK (quantity > 0)
);
CREATE INDEX idx_order_items_order ON order_items (order_id);

-- ===========================================================================
-- 7. PAIEMENTS, ESCROW, WALLET
-- ===========================================================================

-- Tentative de paiement (CinetPay / PayDunya). Une par order_group.
CREATE TABLE payments (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_group_id UUID NOT NULL REFERENCES order_groups(id) ON DELETE RESTRICT,
  payer_id       UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  method         payment_method NOT NULL,
  amount         BIGINT NOT NULL,
  status         payment_status NOT NULL DEFAULT 'pending',
  provider       VARCHAR(40),                   -- cinetpay / paydunya
  provider_ref   TEXT,                          -- transaction id externe
  provider_data  JSONB,                         -- payload webhook
  paid_at        TIMESTAMPTZ,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_payment_amount CHECK (amount > 0)
);
CREATE INDEX idx_payments_group    ON payments (order_group_id);
CREATE INDEX idx_payments_provider ON payments (provider_ref);

-- Séquestre : fonds bloqués par commande → libérés après confirmation livraison.
CREATE TABLE escrow_holds (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id        UUID NOT NULL UNIQUE REFERENCES orders(id) ON DELETE RESTRICT,
  amount          BIGINT NOT NULL,
  status          escrow_status NOT NULL DEFAULT 'held',
  dispute_deadline TIMESTAMPTZ,                 -- 48h après réception
  released_at     TIMESTAMPTZ,
  refunded_at     TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_escrow_status ON escrow_holds (status, dispute_deadline);

-- Portefeuille ARSODE (1 par utilisateur).
CREATE TABLE wallets (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE RESTRICT,
  balance    BIGINT NOT NULL DEFAULT 0,         -- FCFA
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_wallet_balance CHECK (balance >= 0)
);

-- Grand livre du wallet (source de vérité ; le solde est dérivé/vérifiable).
CREATE TABLE wallet_transactions (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  wallet_id   UUID NOT NULL REFERENCES wallets(id) ON DELETE RESTRICT,
  type        wallet_tx_type NOT NULL,
  direction   wallet_tx_direction NOT NULL,
  amount      BIGINT NOT NULL,
  balance_after BIGINT NOT NULL,                -- solde après opération (audit)
  order_id    UUID REFERENCES orders(id) ON DELETE SET NULL,
  reference   TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_wtx_amount CHECK (amount > 0)
);
CREATE INDEX idx_wtx_wallet ON wallet_transactions (wallet_id, created_at DESC);

-- Demandes de retrait des gains (vers OM / Wave / banque).
CREATE TABLE payouts (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  amount       BIGINT NOT NULL,
  destination  payout_destination NOT NULL,
  destination_account VARCHAR(60) NOT NULL,     -- numéro OM/Wave ou IBAN
  status       payout_status NOT NULL DEFAULT 'requested',
  provider_ref TEXT,
  processed_at TIMESTAMPTZ,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_payout_amount CHECK (amount > 0)
);
CREATE INDEX idx_payouts_user ON payouts (user_id, created_at DESC);

-- Factures PDF (boutiques pro).
CREATE TABLE invoices (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id      UUID NOT NULL UNIQUE REFERENCES orders(id) ON DELETE RESTRICT,
  invoice_number VARCHAR(30) NOT NULL UNIQUE,
  pdf_url       TEXT,
  amount        BIGINT NOT NULL,
  issued_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ===========================================================================
-- 8. LIVRAISON
-- ===========================================================================

-- Zones de livraison + tarification de base.
CREATE TABLE delivery_zones (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name        VARCHAR(80) NOT NULL,             -- Dakar Plateau, Pikine…
  city        VARCHAR(80) NOT NULL,
  base_fee    BIGINT NOT NULL DEFAULT 0,        -- FCFA
  per_km_fee  BIGINT NOT NULL DEFAULT 0,
  area        GEOGRAPHY(POLYGON, 4326),
  is_active   BOOLEAN NOT NULL DEFAULT TRUE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Points relais.
CREATE TABLE pickup_points (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name       VARCHAR(120) NOT NULL,
  address    TEXT NOT NULL,
  city       VARCHAR(80) NOT NULL,
  location   GEOGRAPHY(POINT, 4326) NOT NULL,
  is_active  BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_pickup_location ON pickup_points USING GIST (location);

-- Livraison rattachée à une commande.
CREATE TABLE deliveries (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id         UUID NOT NULL UNIQUE REFERENCES orders(id) ON DELETE RESTRICT,
  courier_id       UUID REFERENCES users(id) ON DELETE SET NULL,
  pickup_point_id  UUID REFERENCES pickup_points(id) ON DELETE SET NULL,
  zone_id          UUID REFERENCES delivery_zones(id) ON DELETE SET NULL,
  status           delivery_status NOT NULL DEFAULT 'pending',
  fee              BIGINT NOT NULL DEFAULT 0,
  is_express       BOOLEAN NOT NULL DEFAULT FALSE,
  confirmation_code VARCHAR(4),                  -- OTP 4 chiffres à la remise
  pickup_location  GEOGRAPHY(POINT, 4326),
  dropoff_location GEOGRAPHY(POINT, 4326),
  assigned_at      TIMESTAMPTZ,
  delivered_at     TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_deliveries_courier ON deliveries (courier_id, status);
CREATE INDEX idx_deliveries_status  ON deliveries (status);

-- Timeline de suivi (Préparation → Collecte → En route → Livré) + points GPS.
CREATE TABLE delivery_tracking_events (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  delivery_id  UUID NOT NULL REFERENCES deliveries(id) ON DELETE CASCADE,
  status       delivery_status NOT NULL,
  location     GEOGRAPHY(POINT, 4326),
  note         TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_tracking_delivery ON delivery_tracking_events (delivery_id, created_at);

-- ===========================================================================
-- 9. AVIS & ÉVALUATIONS
-- ===========================================================================

-- Avis lié à une commande réelle (acheteur↔vendeur). Un seul par sens et commande.
CREATE TABLE reviews (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id     UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  author_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  direction    review_direction NOT NULL,
  rating       SMALLINT NOT NULL,
  comment      TEXT,
  photos       JSONB,                            -- ["url1","url2"]
  reply        TEXT,                             -- réponse du vendeur
  replied_at   TIMESTAMPTZ,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_rating CHECK (rating BETWEEN 1 AND 5),
  UNIQUE (order_id, direction)
);
CREATE INDEX idx_reviews_target ON reviews (target_id, created_at DESC);

-- ===========================================================================
-- 10. LIVE SHOPPING
-- ===========================================================================

CREATE TABLE live_sessions (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  host_id       UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title         VARCHAR(140) NOT NULL,
  status        live_status NOT NULL DEFAULT 'scheduled',
  agora_channel VARCHAR(80),                      -- canal Agora.io
  thumbnail_url TEXT,
  replay_url    TEXT,                             -- rediffusion 24h
  peak_viewers  INTEGER NOT NULL DEFAULT 0,
  scheduled_at  TIMESTAMPTZ,
  started_at    TIMESTAMPTZ,
  ended_at      TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_live_host   ON live_sessions (host_id);
CREATE INDEX idx_live_status ON live_sessions (status, scheduled_at);

-- Produits épinglés pendant un live.
CREATE TABLE live_products (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  live_id     UUID NOT NULL REFERENCES live_sessions(id) ON DELETE CASCADE,
  listing_id  UUID NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  position    SMALLINT NOT NULL DEFAULT 0,
  is_pinned   BOOLEAN NOT NULL DEFAULT FALSE,
  UNIQUE (live_id, listing_id)
);

-- Chat temps réel du live.
CREATE TABLE live_messages (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  live_id    UUID NOT NULL REFERENCES live_sessions(id) ON DELETE CASCADE,
  user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body       TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_live_messages ON live_messages (live_id, created_at);

-- ===========================================================================
-- 11. ABONNEMENTS & MONÉTISATION
-- ===========================================================================

-- Catalogue des plans (Free / Starter / Pro / Business).
CREATE TABLE subscription_plans (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tier             subscription_tier NOT NULL UNIQUE,
  name             VARCHAR(40) NOT NULL,
  price_monthly    BIGINT NOT NULL DEFAULT 0,    -- FCFA
  price_annual     BIGINT NOT NULL DEFAULT 0,
  commission_rate  NUMERIC(5,4) NOT NULL,        -- ex: 0.0500 = 5%
  max_active_listings INTEGER,                    -- NULL = illimité
  monthly_boosts   INTEGER NOT NULL DEFAULT 0,
  features         JSONB,                         -- { "live_shopping": true, "analytics": true }
  is_active        BOOLEAN NOT NULL DEFAULT TRUE,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Abonnement actif d'un utilisateur/boutique.
CREATE TABLE subscriptions (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plan_id      UUID NOT NULL REFERENCES subscription_plans(id) ON DELETE RESTRICT,
  status       subscription_status NOT NULL DEFAULT 'active',
  cycle        billing_cycle NOT NULL DEFAULT 'monthly',
  trial_ends_at TIMESTAMPTZ,
  current_period_end TIMESTAMPTZ,
  cancelled_at TIMESTAMPTZ,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_subs_user ON subscriptions (user_id) WHERE status IN ('active','trialing');

-- Boost / mise en avant d'une annonce.
CREATE TABLE boosts (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id  UUID NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  amount      BIGINT NOT NULL,                  -- FCFA
  status      boost_status NOT NULL DEFAULT 'pending',
  starts_at   TIMESTAMPTZ,
  ends_at     TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_boosts_active ON boosts (status, ends_at) WHERE status = 'active';

-- Parrainage (code → récompense à la 1re vente du filleul).
CREATE TABLE referrals (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  referrer_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  referee_id  UUID REFERENCES users(id) ON DELETE SET NULL,
  code        VARCHAR(20) NOT NULL UNIQUE,
  status      referral_status NOT NULL DEFAULT 'pending',
  reward_amount BIGINT NOT NULL DEFAULT 500,    -- 500 FCFA
  rewarded_at TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_referrals_referrer ON referrals (referrer_id);

-- ===========================================================================
-- 12. GAMIFICATION VENDEUR
-- ===========================================================================

CREATE TABLE seller_stats (
  user_id        UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  level          seller_level NOT NULL DEFAULT 'beginner',
  points         INTEGER NOT NULL DEFAULT 0,
  total_sales    INTEGER NOT NULL DEFAULT 0,
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE points_transactions (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  points     INTEGER NOT NULL,                  -- peut être négatif (dépense)
  reason     VARCHAR(80) NOT NULL,              -- "weekly_challenge", "boost_redeem"…
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_points_user ON points_transactions (user_id, created_at DESC);

CREATE TABLE challenges (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title       VARCHAR(120) NOT NULL,
  description TEXT,
  reward_points INTEGER NOT NULL DEFAULT 0,
  target      INTEGER NOT NULL DEFAULT 1,        -- ex: publier 3 annonces
  starts_at   TIMESTAMPTZ,
  ends_at     TIMESTAMPTZ,
  is_active   BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE user_challenges (
  user_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  challenge_id UUID NOT NULL REFERENCES challenges(id) ON DELETE CASCADE,
  progress     INTEGER NOT NULL DEFAULT 0,
  completed_at TIMESTAMPTZ,
  PRIMARY KEY (user_id, challenge_id)
);

-- ===========================================================================
-- 13. CONFIANCE & SÉCURITÉ
-- ===========================================================================

-- Signalements (annonce, utilisateur, message, avis, live).
CREATE TABLE reports (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id  UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target_type  report_target_type NOT NULL,
  target_id    UUID NOT NULL,                   -- polymorphe (résolu côté app)
  reason       report_reason NOT NULL,
  details      TEXT,
  status       report_status NOT NULL DEFAULT 'open',
  resolved_by  UUID REFERENCES users(id) ON DELETE SET NULL,
  resolved_at  TIMESTAMPTZ,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_reports_target ON reports (target_type, target_id);
CREATE INDEX idx_reports_status ON reports (status) WHERE status IN ('open','reviewing');

-- Détections IA anti-fraude.
CREATE TABLE fraud_flags (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id   UUID REFERENCES listings(id) ON DELETE CASCADE,
  user_id      UUID REFERENCES users(id) ON DELETE CASCADE,
  signal       fraud_signal_type NOT NULL,
  confidence   NUMERIC(4,3) NOT NULL,           -- 0 → 1
  details      JSONB,
  is_resolved  BOOLEAN NOT NULL DEFAULT FALSE,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_fraud_listing ON fraud_flags (listing_id) WHERE is_resolved = FALSE;

-- Journal des actions de modération.
CREATE TABLE moderation_actions (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  moderator_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  target_type report_target_type NOT NULL,
  target_id   UUID NOT NULL,
  action      VARCHAR(40) NOT NULL,             -- approve / reject / suspend / ban / delete
  reason      TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_moderation_target ON moderation_actions (target_type, target_id);

-- ===========================================================================
-- 14. NOTIFICATIONS
-- ===========================================================================

CREATE TABLE notifications (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type        notification_type NOT NULL,
  title       VARCHAR(140) NOT NULL,
  body        TEXT,
  data        JSONB,                            -- deep link payload
  read_at     TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_notifications_user ON notifications (user_id, created_at DESC);

-- Préférences fines par type de notification + token push.
CREATE TABLE notification_preferences (
  user_id     UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  preferences JSONB NOT NULL DEFAULT '{}',      -- { "new_offer": true, "price_drop": false }
  push_tokens JSONB NOT NULL DEFAULT '[]',      -- jetons Expo / FCM
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ===========================================================================
-- 15. SYSTÈME & ADMIN
-- ===========================================================================

-- Mots-clés interdits (modération annonces).
CREATE TABLE banned_keywords (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  keyword    CITEXT NOT NULL UNIQUE,
  severity   SMALLINT NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Paramètres applicatifs (clé/valeur).
CREATE TABLE app_settings (
  key        VARCHAR(80) PRIMARY KEY,
  value      JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Journal d'audit / sécurité.
CREATE TABLE audit_logs (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id    UUID REFERENCES users(id) ON DELETE SET NULL,
  action      VARCHAR(80) NOT NULL,
  entity_type VARCHAR(40),
  entity_id   UUID,
  metadata    JSONB,
  ip_address  INET,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_audit_actor  ON audit_logs (actor_id, created_at DESC);
CREATE INDEX idx_audit_entity ON audit_logs (entity_type, entity_id);

-- ===========================================================================
-- 16. TRIGGERS updated_at (appliqués automatiquement à toutes les tables
--     possédant une colonne updated_at)
-- ===========================================================================
DO $$
DECLARE r RECORD;
BEGIN
  FOR r IN
    SELECT table_name
    FROM information_schema.columns
    WHERE column_name = 'updated_at'
      AND table_schema = 'public'
  LOOP
    EXECUTE format(
      'CREATE TRIGGER trg_%I_updated_at BEFORE UPDATE ON %I
       FOR EACH ROW EXECUTE FUNCTION set_updated_at();',
      r.table_name, r.table_name
    );
  END LOOP;
END $$;

-- ===========================================================================
-- 17. DONNÉES DE RÉFÉRENCE (seed minimal — plans d'abonnement)
-- ===========================================================================
INSERT INTO subscription_plans (tier, name, price_monthly, price_annual, commission_rate, max_active_listings, monthly_boosts, features) VALUES
  ('free',     'Free',     0,     0,      0.0500, 5,    0, '{"live_shopping": false, "analytics": false, "catalog_import": false, "api": false}'),
  ('starter',  'Starter',  2500,  25000,  0.0300, 20,   1, '{"live_shopping": false, "analytics": false, "catalog_import": false, "api": false}'),
  ('pro',      'Pro',      8000,  80000,  0.0200, NULL, 5, '{"live_shopping": true, "analytics": true, "catalog_import": false, "api": false}'),
  ('business', 'Business', 20000, 200000, 0.0000, NULL, 5, '{"live_shopping": true, "analytics": true, "catalog_import": true, "api": true}');

-- Catégories racines (extrait des segments du brief).
INSERT INTO categories (name, slug, icon, position) VALUES
  ('Vêtements & Mode', 'mode',        'shirt',     1),
  ('Électronique',     'electronique','smartphone',2),
  ('Maison & Déco',    'maison',      'sofa',      3),
  ('Alimentation',     'alimentation','utensils',  4),
  ('Véhicules',        'vehicules',   'car',       5),
  ('Immobilier',       'immobilier',  'home',      6),
  ('Services',         'services',    'wrench',    7),
  ('Emploi',           'emploi',      'briefcase', 8),
  ('Animaux',          'animaux',     'paw',       9);

-- ============================================================================
--  FIN DU SCHÉMA — ARSODE v1.0
-- ============================================================================
