# Changelog

Toutes les notes de version notables de SRS sont documentées ici.

Le format s’inspire de [Keep a Changelog](https://keepachangelog.com/fr/1.1.0/),
et le projet suit le [Semantic Versioning](https://semver.org/lang/fr/).

La source de vérité du numéro est `package.json` (alignée avec `app.json` et
`src/version.ts`). L’UI lit `src/version.ts`.

## [0.1.0] — 2026-12-15

Première version produit : web / PWA, OCR des preuves, édition / suppression,
déploiement GitHub Pages.

### Web / PWA

- Priorité Expo web avec layout responsive (nav latérale desktop, onglets mobile).
- Manifeste PWA, icônes et service worker léger pour installabilité.
- Export statique web (`npm run build:web`).

### OCR des preuves

- Flux ajouter → OCR → validation humaine → rattachement à un soin.
- Parsing heuristique local des captures (CPAM, mutuelle, banque, paiement).
- Fallback démo clair lorsque le module OCR natif est indisponible (navigateur).

### Modifier / supprimer

- Édition et suppression des preuves, soins, remboursements et virements.
- Actions compactes sur une ligne, confirmation avant suppression.
- Cascade des liens (ex. suppression d’un soin sans orphelins cassés).

### GitHub Pages

- Déploiement automatique sur push `main` via Actions.
- App live : https://karma-yrb.github.io/srs/

### Versioning

- Numéro de version affiché à côté de SRS, cliquable vers les notes de version.
- CHANGELOG semver + script `npm run bump`.

[0.1.0]: https://github.com/karma-yrb/srs/releases/tag/v0.1.0
