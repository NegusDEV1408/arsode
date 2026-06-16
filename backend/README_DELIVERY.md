# ARSODE — Module `delivery` (livraison · tracking · tarif dynamique)

Réseau de livreurs partenaires, tarification dynamique (distance × zone × urgence), suivi temps réel sur carte, et confirmation de remise par code OTP. Intégré au cycle de commande par événements.

## Tarification dynamique

`prix = base_zone + (prix_km × distance)`, majoré ×1.7 en express, arrondi au multiple de 5 (CinetPay).

- **Distance** : haversine entre point de collecte (annonce) et point de dépôt (adresse).
- **Zone** : déterminée par le point de dépôt via PostGIS `ST_Contains` sur les polygones de `delivery_zones` ; à défaut, tarif par défaut (base 500, 150/km).
- **ETA** : 15 min de prise en charge + distance / 18 km/h (vitesse moto en ville).

`POST /api/v1/delivery/quote` → estimation à afficher au checkout. **Et surtout** : le checkout du module `orders` appelle désormais ce calcul par vendeur (fini le forfait), avec repli automatique si une coordonnée manque.

## Cycle de vie (statuts)

```
pending → assigned → collecting → in_transit → delivered
   ▲          ▲           ▲            ▲            ▲
 créée    livreur     colis pris   en route    code OTP
 (auto)   accepte                              validé
```

- **Création automatique** : à la commande payée, un événement `order.paid` déclenche la création de la livraison (sauf remise en main propre).
- **Job-board** : les livraisons `pending` sont visibles par les livreurs disponibles à proximité (modèle coursier indépendant — persona Moussa). Le livreur accepte une mission.
- **Confirmation de remise** : code à **4 chiffres** fourni à l'acheteur ; le livreur le saisit à la remise. Validé → livraison `delivered`, ce qui émet `delivery.delivered` → la commande passe en « livré » et **ouvre la fenêtre de contestation de 48h** (module `orders`).

## Endpoints

| Méthode & route | Acteur | Description |
|---|---|---|
| `POST /api/v1/delivery/quote` | acheteur | Estimation tarif + ETA |
| `GET /api/v1/delivery/by-order/:orderId` | parties | Suivi + historique + position livreur |
| `POST /api/v1/delivery/:id/accept` | livreur | Prendre une mission (`pending → assigned`) |
| `POST /api/v1/delivery/:id/collect` | livreur | `→ collecting` |
| `POST /api/v1/delivery/:id/transit` | livreur | `→ in_transit` |
| `POST /api/v1/delivery/:id/location` | livreur | Mise à jour position GPS |
| `POST /api/v1/delivery/:id/confirm` | livreur | Saisie du code → `delivered` |
| `POST /api/v1/courier/availability` | livreur | Se rendre (in)disponible |
| `POST /api/v1/courier/location` | livreur | Position courante |
| `GET /api/v1/courier/jobs?lat=&lng=&radiusKm=` | livreur | Missions proches |
| `GET /api/v1/courier/deliveries` | livreur | Mes courses en cours |

## Suivi temps réel (Socket.io, namespace `/track`)

```ts
const socket = io('https://api.arsode.sn/track', { auth: { token: accessToken } });
socket.emit('delivery:track', { orderId });
socket.on('delivery:location', ({ lat, lng }) => updateMapMarker(lat, lng));
socket.on('delivery:status', ({ status }) => updateStatusBar(status));
```

L'app livreur envoie sa position en REST (`/delivery/:id/location`) ; chaque mise à jour émet un événement diffusé aux abonnés du suivi. Le code de remise n'est exposé qu'à l'acheteur.

## Intégration avec `orders` (par événements, sans couplage fort)

```
PaymentsService.fulfill ──emit('order.paid')──▶ DeliveryService.createForOrder
DeliveryService.confirm ──emit('delivery.delivered')──▶ OrdersService.markDeliveredInternal
```

`OrdersModule` importe `DeliveryModule` uniquement pour la tarification ; le reste passe par l'`EventEmitter` global (pas de dépendance circulaire).

## À suivre

- **Dispatch automatique** (assignation au livreur le plus proche) plutôt que job-board, si le réseau le justifie.
- **Partenaires logistiques** (DHL, Senpost, AGL) : implémenter des providers de livraison externes derrière une interface commune.
- **Points relais** : la table `pickup_points` existe ; ajouter le choix d'un relais au checkout et le retrait avec code.
- **Zones Dakar** : à charger dans `delivery_zones` (polygones + tarifs) via le seed ou l'admin pour activer le tarif par zone.
- **Position temps réel** : brancher l'adaptateur Redis de Socket.io pour le multi-instances.
