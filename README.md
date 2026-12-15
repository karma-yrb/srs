# SRS — Suivi remboursements santé

Application **web / PWA d’abord** (Expo + React Native + TypeScript), avec chemin mobile natif plus tard, pour suivre et recouper :

- soins / consultations payés
- remboursements CPAM
- remboursements mutuelle
- virements bancaires reçus
- reste à charge final

Objectif métier : **soin → CPAM → mutuelle → banque → reste à charge**.

Dépôt GitHub : [karma-yrb/srs](https://github.com/karma-yrb/srs)

**App web (GitHub Pages)** : [https://karma-yrb.github.io/srs/](https://karma-yrb.github.io/srs/)

## Priorité produit

1. **Navigateur / PWA** pour valider le visuel et le flux Preuves rapidement
2. Android (development build) ensuite pour l’OCR natif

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

Compléments :

- **`expo-image-picker`** pour galerie / fichier (web) / caméra (natif)
- parsing heuristique local (`src/ocr/parseOcrText.ts`)
- **fallback démo** si le module natif est indisponible (**navigateur**, Expo Go sans development build) : texte d'exemple + même parsing, pour tester validation et rattachement

OCR natif réel = **development build** (`npx expo run:ios|android` ou EAS `development`), pas le navigateur.

## Stack

- Expo SDK 58 + Expo Router (`src/app/`)
- React Native Web (`react-dom`, `react-native-web`, `@expo/metro-runtime`)
- PWA : `public/manifest.json`, icônes, service worker léger `public/sw.js`
- `expo-text-extractor` + `expo-image-picker`

## Structure

```text
src/
  app/
    (tabs)/              # synthèse, soins, remboursements, banque, preuves
    preuves/             # ajouter → valider → lier
    editer/              # modifier / supprimer preuves, soins, remboursements, virements
    notes.tsx            # notes de version (changelog lisible)
  components/
  hooks/useLayoutMode.ts # breakpoint desktop web
  ocr/
  state/ProofStore.tsx   # create + update/delete (cascade liens)
  version.ts             # APP_VERSION + RELEASE_NOTES (UI)
CHANGELOG.md             # notes semver (humain / git)
scripts/bump-version.mjs # npm run bump
public/
  index.html             # meta PWA + enregistrement SW
  manifest.json
  logo192.png / logo512.png
  sw.js
```

## Démarrage web (recommandé)

```bash
npm install
npm run web
```

Puis ouvrir l’URL affichée par Expo (souvent `http://localhost:8081`). Avec `experiments.baseUrl` = `/srs`, le chemin local peut être `http://localhost:8081/srs/`.

Équivalent :

```bash
npm start
# puis touche `w`, ou :
npx expo start --web
```

Export statique web :

```bash
npm run build:web
# sortie dans dist/
```

### Installer la PWA

1. Lancer l’app en web (`npm run web`) ou servir `dist/` en HTTPS.
2. Dans Chrome / Edge (desktop) : icône **Installer** dans la barre d’adresse, ou menu → **Installer l’application**.
3. Sur mobile (Android Chrome) : menu → **Ajouter à l’écran d’accueil**.
4. Sur iOS Safari : Partager → **Sur l’écran d’accueil**.

Prérequis navigateur : `manifest.json` + icônes (déjà dans `public/`). Le service worker (`sw.js`) s’enregistre depuis `public/index.html` (cache réseau-first léger, pas de cache agressif).

## Déploiement web (GitHub Pages)

Chaque push sur `main` lance le workflow [Deploy GitHub Pages](.github/workflows/deploy-github-pages.yml) :

1. `npm ci`
2. `npm run build:web` (`expo export --platform web` → dossier `dist/`)
3. copie `index.html` → `404.html` (fallback SPA) + `.nojekyll`
4. publication de `dist/` via GitHub Actions Pages

Config importante :

- `experiments.baseUrl` = `/srs` dans `app.json` (sous-chemin `https://karma-yrb.github.io/srs/`)
- `web.output` = `single` (SPA / PWA)
- chemins PWA (`manifest`, `sw.js`, `startUrl` / `scope`) alignés sur `/srs/`

Pages Source du dépôt : **GitHub Actions**. Déclenchement manuel possible via *Actions → Deploy GitHub Pages → Run workflow*.

## Autres commandes

```bash
npm run typecheck
npm run lint
npm run bump -- patch   # voir section Versioning
npm run android
npm run ios
npm run web
npm run build:web
```

Pour l'OCR natif :

```bash
npx expo run:ios
# ou
npx expo run:android
# ou
npx eas-cli@latest build --profile development
```

## Flux OCR (MVP)

1. Onglet **Preuves** → **Ajouter une preuve**
2. Choisir le type, prendre / sélectionner une ou plusieurs captures
3. Lancer l'OCR → champs préremplis (date, montant, libellé, …)
4. Corriger puis valider (obligatoire)
5. Rattacher à un soin existant, créer le soin, ou laisser dans la file **à classer**

Sur **web**, une bannière indique clairement le **mode OCR démo (fallback)**.

## Modifier / supprimer

Sur Preuves (file à classer + preuves enregistrées), Soins, Remboursements et Virements :

- **Modifier** ouvre un écran d’édition (date, montant, libellé, type, lien soin, etc.)
- **Supprimer** demande une confirmation (dialog navigateur sur web)
- Suppression d’un soin : remboursements liés retirés, preuves remises « à classer », liens virement nettoyés (pas d’orphelins cassés)

## UI web

- Contenu centré (max ~960px) sur grand écran
- Navigation latérale desktop ; barre d’onglets en bas sur mobile web
- Écran Preuves adapté (fichier / galerie, pas de caméra web)

## Limites connues

- OCR dans le navigateur = **fallback démo**, pas d’extraction réelle des pixels
- Caméra web non proposée (fichier / galerie uniquement)
- Service worker minimal : utile pour l’installabilité / offline léger ; ne remplace pas une app native
- Données encore locales en mémoire (store MVP), pas de backend

## Versioning produit

Source de vérité : **`package.json` → `version`** (semver), alignée avec :

- `app.json` → `expo.version`
- `src/version.ts` → `APP_VERSION` + `RELEASE_NOTES` (affichage UI)
- `CHANGELOG.md` (notes humaines)

Dans l’app, le numéro **v0.1.0** apparaît à côté de **SRS** (nav latérale et en-tête d’écran). Un clic ouvre la page **Notes de version** (`/notes` → [https://karma-yrb.github.io/srs/notes](https://karma-yrb.github.io/srs/notes)).

### Convention de commits

Messages **clairs et détaillés** (verbe à l’infinitif / passé composé, contexte métier) :

- une intention par commit, assez précise pour relire l’historique sans le diff ;
- à chaque **livraison visible** : bump de version + entrée changelog **dans le même commit** (ou immédiatement avant le push `main`) ;
- éviter les messages vagues (`fix`, `wip`, `update`).

Exemples :

```text
Ajouter modification et suppression des entrées (preuves, soins, remboursements, virements).
Configurer le déploiement GitHub Pages pour l'export Expo web.
Bump 0.1.0 : première version web/PWA, OCR, édition et Pages.
```

### Bumper une version

```bash
# patch 0.1.0 → 0.1.1
npm run bump -- patch --summary "Corrige le libellé des stats Preuves." --notes "UI: Stats Preuves plus courtes."

# minor / major, ou version explicite
npm run bump -- minor --summary "…"
npm run bump -- 0.2.0 --summary "…" --notes "Web: …" "OCR: …"
```

Le script met à jour `package.json`, `app.json`, `src/version.ts` et préfixe `CHANGELOG.md`. Relire les notes, puis :

```bash
npm run typecheck && npm run lint
git add -A
git commit -m "Bump 0.1.1 : …"
git push origin main   # déclenche GitHub Pages
```

## Remotes

Ce projet peut vivre sur Origin (Cloud Agent) et sur GitHub. L'historique Git est partagé.
