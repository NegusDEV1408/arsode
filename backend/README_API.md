# ARSODE — API & OpenAPI

L'API REST est versionnée sous `/api/v1`. Deux représentations du contrat :

## 1. Spec vivante (source de vérité)

Générée automatiquement depuis les contrôleurs et les DTO Zod (via `nestjs-zod` + `@nestjs/swagger`) — elle ne peut pas dériver du code.

```bash
npm run start:dev
# Swagger UI : http://localhost:3000/docs
# JSON brut  : http://localhost:3000/docs-json
```

Export d'un fichier statique :

```bash
npm run openapi:export   # → openapi.generated.json
```

## 2. Instantané `openapi.yaml`

Document OpenAPI 3.0 complet (50 endpoints, 30 schémas) à remettre dès maintenant à l'équipe front et aux partenaires, ou à importer dans Postman / Insomnia / un générateur de client TypeScript :

```bash
npx openapi-typescript openapi.yaml -o ../mobile/src/api/types.ts
```

> C'est un instantané : en cas de doute, la spec de `/docs-json` fait foi.

## Conventions

- **Auth** : `Authorization: Bearer <accessToken>`. Sur `401`, rejouer `/auth/refresh` puis la requête.
- **Montants** : FCFA entiers sérialisés en **chaîne** (`"185000"`) — éviter la perte de précision JS sur les `BigInt`.
- **Erreurs** : format NestJS `{ statusCode, message, error }` (`message` peut être un tableau pour les erreurs de validation Zod).
- **Pagination** : recherche d'annonces et historiques en `page`/`limit` ou `before` (infinite scroll).
- **Temps réel** (hors REST) : Socket.io — messagerie sur `/ws`, suivi de livraison sur `/track`, jeton JWT dans le handshake.

## Couverture par domaine

Auth (12) · Listings + Categories (9) · Orders + Payments (12) · Delivery + Courier (10) · Conversations + Offers + Blocks (10).
