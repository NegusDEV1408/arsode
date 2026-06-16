# ARSODE — Module `orders` (commande · escrow · paiement)

Le moteur commerce. Panier multi-vendeurs, paiement agrégé (CinetPay : Orange Money / Wave / Free Money / carte), **séquestre par vendeur** avec protection acheteur, et portefeuille interne en grand livre.

## Le flux complet

```
1. POST /orders/checkout
   → totaux calculés CÔTÉ SERVEUR (jamais le client)
   → 1 order_group (1 paiement) + N orders (1 par vendeur) + order_items (prix figés)
   → commission par vendeur selon son plan ; seller_payout = subtotal − commission
   → initiation du paiement

2. Paiement
   • Mobile Money / carte → renvoie une payment_url CinetPay
   • wallet               → débit immédiat + exécution
   • cash_on_delivery     → commandes confirmées, règlement à la livraison

3. POST /payments/cinetpay/webhook  (appelé par CinetPay)
   → on NE fait PAS confiance au corps : on rappelle /payment/check
   → si succès : order_group payé, escrow CRÉÉ (held) par commande,
     stock décrémenté, annonces marquées vendues, vendeurs notifiés
   → idempotent (rejeu du webhook sans effet)

4. Cycle commande (vendeur) : confirm → prepare → ship → deliver
   deliver → ouvre la fenêtre de contestation de 48h (escrow.dispute_deadline)

5. Dénouement du séquestre
   • acheteur confirme réception → libération immédiate (crédit wallet vendeur)
   • sinon, libération AUTOMATIQUE 48h après livraison (cron)
   • litige → remboursement (auto si non résolu sous 72h)
   • annulation avant expédition → remboursement + restock
```

## Endpoints

| Méthode & route | Acteur | Description |
|---|---|---|
| `POST /api/v1/orders/checkout` | acheteur | Crée le groupe + commandes + initie le paiement |
| `GET /api/v1/orders` | acheteur | Mes achats |
| `GET /api/v1/orders/sales` | vendeur | Mes ventes |
| `GET /api/v1/orders/:id` | les deux | Détail |
| `POST /api/v1/orders/:id/confirm` | vendeur | `paid → confirmed` |
| `POST /api/v1/orders/:id/prepare` | vendeur | `→ preparing` |
| `POST /api/v1/orders/:id/ship` | vendeur | `→ shipped` |
| `POST /api/v1/orders/:id/deliver` | vendeur | `→ delivered` (+ fenêtre 48h) |
| `POST /api/v1/orders/:id/receive` | acheteur | `→ completed` + libération séquestre |
| `POST /api/v1/orders/:id/dispute` | acheteur | Ouvre un litige |
| `POST /api/v1/orders/:id/cancel` | les deux | Annule + rembourse si payé |
| `POST /api/v1/payments/cinetpay/webhook` | CinetPay | Notification (publique) |
| `GET /api/v1/payments/:id/status` | acheteur | Statut d'un paiement |

## Sécurité de l'argent — les invariants

- **Totaux serveur** : prix relus depuis la base au checkout (`order_items` fige le prix). Le client ne fixe jamais un montant.
- **Escrow par commande** : un `order_group` est payé d'un bloc, mais chaque vendeur est réglé séparément après *sa* livraison. La libération crédite `seller_payout` ; la plateforme conserve la commission.
- **Webhook vérifié à la source** : on rappelle `/payment/check` CinetPay, on ne se fie jamais au corps de la notification. Traitement **idempotent**.
- **Wallet = grand livre** : crédits/débits via `UPDATE` conditionnel (anti-course, refus si solde insuffisant), chaque mouvement journalisé avec `balance_after`. Toutes les opérations monétaires sont atomiques (`$transaction`).
- **Restitution du stock** au remboursement ; annonce repassée en `active`.

## Commission par plan

`commission = subtotal × plan.commission_rate` (Free 5 % · Starter 3 % · Pro 2 % · Business 0 %). Plan absent → Free.

## Notes d'intégration & TODO assumés

- **CinetPay** : exige des montants XOF **multiples de 5** (un avertissement est loggé sinon ; à arrondir au niveau pricing). Renseigner `CINETPAY_API_KEY`, `CINETPAY_SITE_ID`, `CINETPAY_NOTIFY_URL`. PayDunya peut être ajouté en implémentant la même interface `PaymentProvider`.
- **Frais de livraison** : forfait provisoire (`DEFAULT_DELIVERY_FEE = 1000 FCFA`, 0 en retrait). Le calcul dynamique (distance/zone) viendra du module `delivery`.
- **Remboursements** : crédités sur le **wallet ARSODE** (réutilisable / retirable), pas de reversement direct OM/Wave en v1.
- **Panier** : le checkout accepte les items en payload (compatible « Acheter maintenant » et envoi du panier). La persistance du panier (`carts`/`cart_items`) relève d'un module `cart`.
- **Cron** : libération/remboursement auto via `@nestjs/schedule` ; à migrer vers **BullMQ** pour la scalabilité (>50k commandes).
- **Factures PDF** pro, **récompense de parrainage** à la 1re vente, **assignation livreur** : modules dédiés.
