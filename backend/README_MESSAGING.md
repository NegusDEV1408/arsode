# ARSODE — Module `messaging` (chat temps réel + offres)

Messagerie 1-to-1 temps réel (Socket.io), pièces jointes (photos, notes vocales), partage de localisation, **offres négociées dans le chat**, blocages et signalements. Messages chiffrés au repos.

## Temps réel (Socket.io, namespace `/ws`)

Connexion authentifiée par JWT dans le handshake :

```ts
import { io } from 'socket.io-client';
const socket = io('https://api.arsode.sn/ws', { auth: { token: accessToken } });

socket.emit('conversation:join', { conversationId });
socket.on('message:new', (msg) => { /* … */ });
socket.on('offer:new', (offer) => { /* … */ });
socket.on('offer:update', (offer) => { /* … */ });
socket.on('typing', ({ userId, typing }) => { /* … */ });
socket.emit('typing', { conversationId, typing: true });
```

Découplage : les services émettent des événements applicatifs (`message.created`, `offer.created`…) ; la gateway les diffuse aux salons (`conv:<id>`). Aucune dépendance circulaire service ↔ gateway.

**On envoie via REST, on reçoit via WebSocket** : le POST passe par la validation Zod et déclenche la diffusion. Pas de logique métier non validée côté socket.

## Endpoints REST

| Méthode & route | Description |
|---|---|
| `POST /api/v1/conversations` | Créer/récupérer une conversation (`listingId` ou `sellerId`) |
| `GET /api/v1/conversations` | Liste avec aperçu du dernier message + interlocuteur |
| `GET /api/v1/conversations/:id/messages` | Historique paginé (`?before=&limit=`) |
| `POST /api/v1/conversations/:id/messages` | Envoyer (text / image / audio / location) |
| `POST /api/v1/conversations/:id/read` | Marquer comme lus |
| `POST /api/v1/conversations/:id/report` | Signaler la conversation |
| `POST /api/v1/conversations/:id/offers` | Faire une offre |
| `POST /api/v1/offers/:id/respond` | `accept` / `reject` / `counter` |
| `POST /api/v1/blocks/:userId` | Bloquer un utilisateur |
| `DELETE /api/v1/blocks/:userId` | Débloquer |

## Types de messages

`text` (corps chiffré), `image` / `audio` (URL Cloudinary + légende optionnelle), `location` (`metadata.lat/lng`), `offer` (généré, `metadata.offerId/amount`), `system` (« Offre acceptée »…).

## Offres dans le chat

Faire une offre crée un message `offer` dans la conversation et notifie l'autre partie. Le destinataire (jamais l'émetteur) peut accepter / refuser / contre-offrer ; chaque réponse génère un message système et émet `offer:update`. Une contre-offre chaîne la précédente (`parentOfferId`).

> **Lien avec l'achat** : une offre acceptée vaut prix convenu. Pour l'honorer au paiement, le module `orders` pourra accepter un `offerId` au checkout et utiliser le montant accepté plutôt que le prix affiché (évolution à prévoir).

## Sécurité & confidentialité

- **Chiffrement au repos** : corps des messages en AES-256-GCM (clé serveur dérivée de `MESSAGE_ENCRYPTION_KEY`). Déchiffré uniquement pour les membres autorisés. Ce n'est **pas** du E2EE — un vrai bout-en-bout demanderait des clés côté client (le serveur ne pourrait plus indexer/modérer). Évolution possible.
- **Contrôle d'accès** : chaque opération vérifie l'appartenance à la conversation ; le WS valide aussi la membership avant de rejoindre un salon.
- **Blocages** : un utilisateur bloqué (dans un sens ou l'autre) ne peut ni démarrer ni alimenter une conversation.
- **Signalement** : 1 appel → entrée dans `reports` pour la modération.

## À suivre

- **Traduction FR ↔ Wolof** (IA) dans le chat : à brancher (appel modèle au rendu, en gardant l'original).
- **Notifications push** : ce module crée les `notifications` en base ; l'envoi Expo/FCM relève du module `notifications`.
- **Numéro masqué (proxy)** : prévu par le brief ; à implémenter au niveau des annonces (ne jamais exposer le téléphone réel).
- **Présence/last-seen** et **accusés de lecture par message** : extensions naturelles de la gateway.
- **Scalabilité multi-instances** : brancher l'adaptateur Redis de Socket.io pour diffuser entre plusieurs nœuds.
