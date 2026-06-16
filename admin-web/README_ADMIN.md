# ARSODE — Back-office (Next.js)

Tableau de bord d'administration : KPIs, modération des annonces, traitement des signalements, arbitrage des litiges, gestion des utilisateurs. Consomme le module `admin` de l'API (protégé par rôle back-office).

## Démarrer

```bash
cd admin-web
npm install
cp .env.example .env.local      # NEXT_PUBLIC_API_BASE_URL
npm run dev                     # http://localhost:3000  (⚠ même port que l'API par défaut)
```

> L'API tourne sur `:3000`. Lancer l'admin sur un autre port : `npm run dev -- -p 3001`, et pointer `NEXT_PUBLIC_API_BASE_URL` vers l'API.

Connexion avec un compte ayant un `staffRole` (`admin`, `moderator` ou `support`).
Compte de démo seedé : `admin@arsode.sn` / `Demo1234`.

## Stack

Next.js 14 (App Router) · React 18 · TypeScript strict · Tailwind CSS · polices Google (Plus Jakarta Sans, DM Sans, Sora) aux couleurs de la charte.

## Pages

| Route | Rôle requis | Contenu |
|---|---|---|
| `/login` | — | Connexion staff (vérifie l'accès via `/admin/stats`) |
| `/` | admin, moderator, support | 8 KPIs : utilisateurs, annonces actives, commandes, GMV, revenus, à modérer, signalements, litiges |
| `/moderation` | admin, moderator | File des annonces `pending_review` → Valider / Refuser (motif) |
| `/reports` | admin, moderator | Signalements ouverts → Sanctionner / Rejeter |
| `/disputes` | admin | Commandes en litige → Rembourser l'acheteur / Payer le vendeur |
| `/users` | admin, moderator, support | Recherche + Suspendre / Réactiver |

## API back-office (module `admin` du backend)

Toutes les routes sont sous `/api/v1/admin`, protégées par le `RolesGuard` (en plus du JWT global) :

```
GET  /admin/stats
GET  /admin/listings/pending
POST /admin/listings/:id/approve
POST /admin/listings/:id/reject        { reason }
GET  /admin/reports
POST /admin/reports/:id/resolve        { action: actioned|dismissed, note? }
GET  /admin/users?status=&q=&limit=
POST /admin/users/:id/status           { status: active|suspended|banned, reason? }
GET  /admin/disputes
POST /admin/disputes/:id/resolve        { resolution: refund_buyer|release_seller, note? }
```

Chaque action de modération est tracée dans `moderation_actions`. La résolution d'un litige réutilise le **séquestre** : `refund_buyer` → `EscrowService.refund` (rembourse + réapprovisionne le stock), `release_seller` → `EscrowService.release` (crédite le vendeur net). Un administrateur ne peut pas changer le statut d'un autre administrateur.

## Reste à construire

- Authentification : auth réservée au staff via cookie httpOnly (actuellement token en `localStorage`, suffisant pour un MVP interne) et garde côté serveur.
- KPIs avancés : séries temporelles (GMV/jour), entonnoir de conversion, top catégories/vendeurs (graphes).
- Modération : détail d'annonce dans un panneau, historique des actions, file des avis et des sessions live.
- Détail utilisateur (commandes, annonces, KYC) et déclenchement de la vérification KYC.
- Pagination et filtres serveur sur toutes les listes.
