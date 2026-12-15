# SRS — Suivi remboursements santé

Application mobile Expo + React Native + TypeScript pour suivre et recouper :

- soins / consultations payés
- remboursements CPAM
- remboursements mutuelle
- virements bancaires reçus
- reste à charge final

Objectif métier : **soin → CPAM → mutuelle → banque → reste à charge**.

Dépôt GitHub : [karma-yrb/srs](https://github.com/karma-yrb/srs)

## Approche produit

Entrée principale = **captures d'écran** (ameli, mutuelle, banque), traitées par **OCR dès le départ**, puis **validation humaine** avant enregistrement.

Types de preuves :

- `paiement_soin`
- `releve_cpam`
- `releve_mutuelle`
- `virement_banque`

Distinction importante :

- relevé organisme = remboursement **annoncé**
- virement bancaire = remboursement **confirmé**

## Choix OCR

Lib retenue : **`expo-text-extractor`** (ML Kit sur Android, Apple Vision sur iOS).

Pourquoi :

- module Expo natif, compatible SDK 52+ (projet en SDK 58) ;
- OCR **on-device**, sans clé cloud ni envoi d'images hors appareil ;
- API simple (`extractTextFromImage`) adaptée au MVP.

Compléments :

- **`expo-image-picker`** pour galerie / caméra ;
- parsing heuristique local (`src/ocr/parseOcrText.ts`) pour date, montant, libellé, référence ;
- **fallback démo** si le module natif est indisponible (web, Expo Go sans development build) : texte d'exemple + même parsing, pour tester le flux de validation.

OCR natif réel = **development build** (`npx expo run:ios|android` ou EAS `development`), pas Expo Go seul.

## Stack

- Expo SDK 58
- React Native
- TypeScript
- Expo Router (`src/app/`)
- `expo-text-extractor` + `expo-image-picker`

## Structure

```text
src/
  app/
    (tabs)/
      index.tsx          # synthèse / reste à charge
      soins.tsx
      remboursements.tsx
      virements.tsx
      preuves.tsx        # file à classer + accès OCR
    preuves/
      ajouter.tsx        # type + captures + lancement OCR
      valider.tsx        # correction humaine des champs
      lier.tsx           # rattachement soin / création
  components/
  data/                  # seed local
  domain/                # reste à charge, statuts, matching
  ocr/                   # runOcr + parse heuristique
  state/ProofStore.tsx   # état local mutable (MVP)
  theme/
  types/
```

## Flux OCR (MVP)

1. Onglet **Preuves** → **Ajouter une preuve**
2. Choisir le type, prendre / sélectionner une ou plusieurs captures
3. Lancer l'OCR → champs préremplis (date, montant, libellé, …)
4. Corriger puis valider (obligatoire)
5. Rattacher à un soin existant, créer le soin, ou laisser dans la file **à classer**
6. Les écrans Synthèse / Soins / Remboursements / Banque se mettent à jour via le store

## Démarrage

```bash
npm install
npm run start
```

Autres commandes :

```bash
npm run typecheck
npm run lint
npm run android
npm run ios
npm run web
```

Pour l'OCR natif :

```bash
npx expo run:ios
# ou
npx expo run:android
# ou
npx eas-cli@latest build --profile development
```

## Comment tester

1. `npm install && npm run start` (web ou simulateur).
2. Ouvrir l'onglet **Preuves** → **Ajouter une preuve**.
3. Choisir un type (ex. `Relevé CPAM`), ajouter une image (n'importe laquelle en fallback).
4. **Lancer l'OCR** → écran de validation avec champs préremplis.
5. Corriger si besoin → **Valider et rattacher à un soin**.
6. Sélectionner un soin (ou en créer un) → la ligne quitte la file à classer.
7. Vérifier Synthèse / Soins / Remboursements selon le type de preuve.

Sur web, l'OCR utilise le **fallback démo** (source affichée sur l'écran de validation).

## Remotes

Ce projet peut vivre sur Origin (Cloud Agent) et sur GitHub. L'historique Git est partagé.
