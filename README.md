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

## Stack

- Expo SDK 58
- React Native
- TypeScript
- Expo Router (`src/app/`)

## Structure

```text
src/
  app/                 # écrans Expo Router
    (tabs)/
      index.tsx        # synthèse / reste à charge
      soins.tsx
      remboursements.tsx
      virements.tsx
  components/          # UI réutilisable
  data/                # données d'exemple (mock local)
  domain/              # calculs métier (reste à charge)
  theme/
  types/               # modèle de données
```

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

## État actuel

Base initiale avec :

- modèle de données typé
- calcul du reste à charge
- données d'exemple locales
- navigation à 4 onglets

À venir :

- ajout de preuves par capture
- pipeline OCR + validation
- file des lignes à classer
- timeline de statut par soin

## Remotes

Ce projet peut vivre sur Origin (Cloud Agent) et sur GitHub. L'historique Git est partagé.