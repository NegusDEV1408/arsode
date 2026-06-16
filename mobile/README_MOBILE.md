# ARSODE — Application mobile (React Native + Expo)

App cliente : design system aux couleurs de la charte, couche API avec rotation de token, état global, i18n français/wolof, navigation à 5 onglets, et les parcours clés (inscription/OTP, recherche, publication, panier & checkout).

## Démarrer

```bash
cd mobile
npm install
npm start            # puis 'a' (Android), 'i' (iOS), ou QR code Expo Go
```

> **API** : par défaut `http://localhost:3000/api/v1` (`app.json` › `extra.apiBaseUrl`).
> Émulateur Android : remplacer `localhost` par `10.0.2.2`. Appareil physique : l'IP locale de la machine backend.

## Stack

React Native 0.74 / Expo SDK 51 · TypeScript strict · React Navigation 7 · TanStack Query · Zustand · i18next · expo-secure-store · expo-web-browser · polices Google (Plus Jakarta Sans, DM Sans, Sora).

## Arborescence

```
src/
  theme/        tokens de la charte (couleurs, radii, espacements, polices)
  lib/          api (fetch + refresh auto), tokenStorage (SecureStore), money (FCFA), config, queryClient
  store/        auth.store (session, login, register, OTP), cart.store (panier)
  i18n/         init + fr.json + wo.json
  navigation/   RootNavigator, AuthNavigator (Login/Register/Otp), TabNavigator (5 onglets), types
  components/    ARButton, ARInput, ARBadge/ARChip, ARPriceTag, ARProductCard
  features/
    auth/        LoginScreen, RegisterScreen, OtpScreen
    listings/    api (search, listing, categories, create), HomeScreen, ListingDetailScreen, PublishScreen
    orders/      api (checkout), CartScreen
    misc/        Placeholder (onglets à venir)
App.tsx          chargement des polices + providers + navigation
```

## Parcours fonctionnels

- **Inscription → OTP** : création de compte (acheteur/vendeur), envoi d'un OTP SMS, vérification du numéro à 6 chiffres, puis activation de la session. Connexion classique téléphone + mot de passe également.
- **Session persistante** : restaurée au lancement via `/auth/me` ; rotation du refresh token transparente sur `401`.
- **Accueil** : grille d'annonces depuis `/listings/search`, accès au panier avec compteur.
- **Fiche produit** : `/listings/{id}` → bouton « Ajouter au panier ».
- **Publication** : formulaire complet (titre, description, prix, catégorie, état, ville, livraison/retrait, image par URL) → `POST /listings` (publication directe).
- **Panier & paiement** : gestion des quantités, choix du mode de remise et du moyen de paiement (Portefeuille, Orange Money, Wave, Free Money, paiement à la livraison) → `POST /orders/checkout` ; ouverture de la page Mobile Money dans le navigateur si l'API renvoie une `paymentUrl`. Sélection/ajout d'adresse pour la livraison à domicile.
- **Messagerie temps réel** : liste des conversations, fil de discussion en direct (Socket.io `/ws`, JWT au handshake), envoi de messages, et **négociation par offres** — proposer un montant, accepter / refuser / faire une contre-offre directement dans le chat.
- **Bilingue** fr/wo (le wolof est réellement traduit).

## Conventions

- Montants FCFA en **chaîne** côté API, formatés via `formatFCFA` (pas de perte de précision BigInt).
- Imports via l'alias `@/` (`babel.config.js` + `tsconfig.json`).
- Tout passe par le client typé `api` (`@/lib/api`) — jamais `fetch` direct.

## Reste à construire (côté app)

- **Carnet d'adresses** (l'API d'adresses reste à exposer côté backend) pour la livraison à domicile au checkout.
- **Upload d'images** réel : `expo-image-picker` + envoi Cloudinary (actuellement image par URL).
- **Suivi de livraison** sur carte (`/track` + Mapbox), et historique des offres au chargement d'une conversation (actuellement les offres reçues en direct sont actionnables ; l'historique d'offres apparaît via les messages de type `offer`).
- **Profil & portefeuille**, **espace livreur** (job-board), recherche avancée (filtres, géolocalisation `expo-location`), sélecteur de langue.
- Qualité : tests de composants (RNTL), E2E (Detox/Maestro), gestion du hors-ligne.
