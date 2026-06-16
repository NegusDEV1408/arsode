# ARSODE — Module `auth` (NestJS)

Authentification complète et déployable : email/téléphone + mot de passe, JWT + refresh avec rotation, OTP SMS (Twilio/Orange), OAuth Google/Apple/Facebook vérifié côté serveur, réinitialisation de mot de passe par OTP, guards et rate limiting.

## Mise en route

```bash
cd backend
cp .env.example .env          # remplir les secrets
npm install
npm run prisma:generate       # génère le client Prisma
npm run prisma:deploy         # applique la migration (base neuve)
npm run start:dev
```

API exposée sous `/api/v1`.

## Endpoints

| Méthode & route | Public | Description |
|---|---|---|
| `POST /api/v1/auth/register` | ✅ | Inscription (crée user + profil + wallet + préférences, envoie l'OTP SMS) |
| `POST /api/v1/auth/login` | ✅ | Connexion email **ou** téléphone + mot de passe |
| `POST /api/v1/auth/refresh` | ✅ | Rotation du refresh token → nouvelle paire |
| `POST /api/v1/auth/logout` | 🔒 | Révoque le refresh token fourni |
| `POST /api/v1/auth/otp/request` | ✅ | (Ré)envoi de l'OTP de vérification du numéro |
| `POST /api/v1/auth/otp/verify` | ✅ | Vérifie le numéro (active le compte) |
| `POST /api/v1/auth/password/forgot` | ✅ | Envoie un OTP de réinitialisation |
| `POST /api/v1/auth/password/reset` | ✅ | Réinitialise le mot de passe via OTP |
| `POST /api/v1/auth/oauth/google` | ✅ | Connexion via `idToken` Google |
| `POST /api/v1/auth/oauth/apple` | ✅ | Connexion via `identityToken` Apple |
| `POST /api/v1/auth/oauth/facebook` | ✅ | Connexion via `accessToken` Facebook |
| `GET  /api/v1/auth/me` | 🔒 | Profil de l'utilisateur courant |

Réponse d'authentification :
```json
{
  "user": { "id": "...", "phone": "+221...", "accountType": "buyer", "profile": { "displayName": "..." } },
  "accessToken": "<jwt>",
  "refreshToken": "<id>.<secret>",
  "expiresIn": "15m"
}
```

## Décisions de sécurité

- **Mots de passe** : bcrypt, **14 rounds** (cahier des charges).
- **Access token** : JWT court (15 min), signé `JWT_ACCESS_SECRET`, payload `{ sub, accountType, staffRole, isCourier, type:'access' }`.
- **Refresh token** : secret aléatoire 256 bits, stocké **haché en SHA-256**. Format `<id>.<secret>` pour lookup direct. **Rotation à chaque usage** (l'ancien est révoqué). Reset mot de passe → révocation de **toutes** les sessions.
- **OTP** : code 6 chiffres, **haché** en base, TTL 10 min, max 5 tentatives, invalidation des codes précédents.
- **OAuth mobile** : le SDK natif obtient le jeton côté client ; le backend le **vérifie** (Google via `google-auth-library`, Apple via JWKS `jose`, Facebook via `debug_token` + Graph). On ne fait jamais confiance à un profil envoyé en clair.
- **Anti-énumération** : `otp/request` et `password/forgot` répondent à l'identique que le compte existe ou non.
- **Rate limiting** : global 1000 req/min ; strict par route (`register` 5/min, `login` 10/min, `otp/request` 3/min…).
- **Validation Zod** sur tous les DTO (`ZodValidationPipe` global), numéro `+221XXXXXXXXX`, mot de passe ≥ 8 + lettre + chiffre.
- **Guards globaux** : `JwtAuthGuard` (exempté par `@Public()`), `ThrottlerGuard`. `RolesGuard` + `@Roles()` disponibles pour le back-office.

## Parcours d'inscription (3 étapes du brief)

Les 3 écrans d'onboarding sont côté mobile ; le backend reçoit le payload complet sur `register`. Le compte est créé `active` avec `phoneVerifiedAt` nul, puis `otp/verify` confirme le numéro. Les vendeurs (`individual_seller`/`pro_shop`) obtiennent en plus un `seller_profiles` + `seller_stats`. Un code de parrainage personnel est généré ; un `referralCode` entrant est enregistré (crédité à la 1re vente du filleul par le futur module `orders`).

## Intégration mobile (React Native + Expo)

1. **Inscription/connexion** → stocker `accessToken` (mémoire / SecureStore) et `refreshToken` (SecureStore).
2. **Requêtes** → header `Authorization: Bearer <accessToken>`.
3. **401** → appeler `refresh`, remplacer la paire, rejouer la requête. Échec du refresh → déconnexion.
4. **Biométrie** (Face ID / empreinte) → déverrouille l'accès local au `refreshToken` stocké ; la biométrie reste côté client, le serveur ne fait qu'émettre les jetons.

## Dépendances aux autres modules / TODO assumés

- **Envoi d'email** (lien de reset alternatif, vérification email) : non inclus — la réinitialisation passe ici par OTP SMS (canal prioritaire au Sénégal). Brancher SendGrid dans un futur `MailService`.
- **KYC** (`kyc_verifications`) : l'upload de pièce d'identité et le webhook Smile Identity relèvent d'un module `kyc` dédié.
- **Récompense de parrainage** : déclenchée à la 1re vente (module `orders`).

## Tests à ajouter (cibles du brief : Jest ≥ 80%)

- `password.service` (hash/compare), `token.service` (rotation, révocation, expiration), `otp.service` (TTL, tentatives, invalidation).
- `auth.service` : inscription (conflit email/téléphone), login (mauvais mot de passe, compte suspendu), reset (révocation des sessions).
- E2E : parcours inscription → OTP → login → refresh → logout.
