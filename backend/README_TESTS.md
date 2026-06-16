# ARSODE — Tests (Jest)

Suite de tests du backend : tests unitaires des services critiques (Prisma simulé, **aucune base requise**) + un test d'intégration du parcours d'achat complet.

## Lancer les tests

```bash
cd backend
npm install
npm run prisma:generate   # indispensable : génère le client Prisma (types + runtime)
npm test                  # toute la suite
npm run test:cov          # avec couverture (seuil 80 % sur les services)
```

> Les tests unitaires n'ouvrent **pas** de connexion à PostgreSQL : Prisma est remplacé par des mocks Jest. `prisma generate` reste nécessaire car les services importent le client (`@prisma/client`) à la compilation.

## Ce qui est couvert

| Fichier | Vérifie |
|---|---|
| `auth/password.service.spec.ts` | bcrypt 14 rounds, vérification, sel (hachages distincts) |
| `auth/token.service.spec.ts` | format `<id>.<secret>`, payload JWT, **rotation** (révocation + réémission), révocation globale, token malformé |
| `auth/otp.service.spec.ts` | code haché (jamais en clair), invalidation des anciens, code correct/incorrect, expiration, max tentatives |
| `messaging/crypto/message-crypto.service.spec.ts` | aller-retour AES-256-GCM, IV aléatoire, intégrité (détection d'altération) |
| `delivery/delivery-pricing.service.spec.ts` | tarif par défaut, distance nulle, majoration express, tarif par zone, repli forfait |
| `orders/checkout.service.spec.ts` | regroupement par vendeur, sous-total, **commission** (5 %), net vendeur, rejet article indisponible |
| `test/purchase-flow.e2e-spec.ts` | **parcours complet** : paiement wallet → débit acheteur → séquestre `held` → événement `order.paid` → libération → crédit vendeur (net) → commande `completed` |

## Le test du parcours d'achat

`test/purchase-flow.e2e-spec.ts` câble les **vrais** services `WalletService`, `EscrowService` et `PaymentsService` avec un Prisma simulé, et vérifie les invariants monétaires de bout en bout sans base :

1. l'acheteur est débité du total ;
2. les fonds passent sous séquestre (`held`, montant = sous-total) ;
3. la commande est marquée payée et `order.paid` est émis (déclencheur de la livraison) ;
4. à la libération, le vendeur est crédité de son **net** (sous-total − commission) et la commande passe `completed`.

## À compléter pour atteindre la cible du cahier des charges (≥ 80 %)

- Tests unitaires des services restants : `auth.service`, `listings.service` (recherche/limites de plan), `orders.service` (transitions + litiges), `delivery.service` (cycle livreur + code OTP), `messaging` (accès, blocages, offres).
- **E2E HTTP** (supertest) contre une base de test PostGIS (Testcontainers recommandé) : parcours inscription → OTP → connexion → publication → recherche → achat → suivi → libération.
- **Mobile** : tests de composants React Native (RNTL) et E2E Detox/Maestro (parcours achat, parcours vente, paiement) — côté app, hors de ce dépôt backend.
