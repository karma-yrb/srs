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

Entrée principale = **import de preuves** : captures d'écran (ameli, mutuelle, banque) via **OCR**, **Excel** (`.xlsx` / `.xls`) ou **PDF** textuel via le **même bouton Importer** (sélection multiple), puis **validation humaine** avant enregistrement.

**Minimisation des données** : après extraction / validation, seuls **date**, **montant**, **intitulé** (plus type de preuve, lien soin, **id bénéficiaire**, éventuellement une référence opérationnelle) sont conservés. Le texte brut et les fichiers sources (images / Excel / PDF) ne sont **pas** persistés.

**Bénéficiaires** : profils prénom/nom enregistrables, **bénéficiaire actif** choisi à l’ouverture / dans l’UI ; l’import (image / Excel / PDF) ne traite que les lignes matchant ce profil ; les entrées sont rattachées à son id.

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

- **`expo-document-picker`** : bouton **Importer** (images + Excel + PDF, multi-fichiers)
- **`expo-image-picker`** : caméra native uniquement
- **`xlsx`** : lecture locale des classeurs (colonnes date / montant / intitulé)
- **`pdfjs-dist`** : extraction de la couche texte des PDF
- extracteurs génériques (`src/parsing/`) + parseur relevé CPAM (`src/ocr/parseCpamReleve.ts`) + parseur extrait bancaire CPAM (`src/ocr/parseBanqueReleve.ts`)
- **fallback démo** si le module natif est indisponible (**navigateur**, Expo Go sans development build) : texte d'exemple + même parsing pour les images ; Excel et PDF textuels sont lus réellement

OCR natif réel = **development build** (`npx expo run:ios|android` ou EAS `development`), pas le navigateur.

## Stack

- Expo SDK 58 + Expo Router (`src/app/`)
- React Native Web (`react-dom`, `react-native-web`, `@expo/metro-runtime`)
- PWA : `public/manifest.json`, icônes, service worker léger `public/sw.js`, `public/version.json`
- `expo-text-extractor` + `expo-document-picker` + `expo-image-picker` + `xlsx` + `pdfjs-dist`

## Structure

```text
src/
  app/                      # routes Expo Router uniquement
    (tabs)/                 # synthèse, soins, remboursements, banque, preuves, virements
    preuves/                # ajouter, saisir, valider, lier, eclater
    editer/                 # modifier / supprimer preuves, soins, remboursements, virements
    notes.tsx               # notes de version (changelog paginé)
    profils.tsx             # bénéficiaires
  components/
    ui/                     # primitives (Screen, boutons, champs, modales)
    preuves/                # widgets du parcours Preuves
    soins/                  # cartes, filtres, tags, montants soin
    beneficiaire/           # sélecteur de bénéficiaire actif
  hooks/                    # layout, sélection, PWA, validation, rattachement, import par type
  domain/
    beneficiaire/           # profils
    soin/                   # catégorie, tags, statut, règlement
    cpam/                   # nature, tiers payant, dates, lots
    mutuelle/               # dates, lots, éclatement
    banque/                 # exclusions
    rapprochement/          # matchCare, matchBankTransfer, références
    preuves/                # doublons, file de validation, purge
  display/                  # libellés et montants d’écran (hors domaine)
  parsing/                  # extracteurs date/montant/réf + lecture Excel
  import/                   # détection, Excel, PDF, modèle mutuelle + fixtures
  ocr/                      # OCR image + parseurs relevé CPAM / banque + fixtures
  state/                    # ProofStore, AuthStore, ConfirmDialog, sync snapshot
  lib/                      # snapshot local/cloud, client Supabase, mise à jour PWA
  types/                    # contrats preuve / remboursement
  utils/                    # dates, montants, texte, persist, paramètres de route
  theme/                    # couleurs pastel
  data/                     # jeu de démo (Camille / Léa Dupont)
  version.ts                # APP_VERSION ; notes chargées sur /notes
  release-notes.json        # notes générées depuis CHANGELOG.md
CHANGELOG.md                # notes semver (humain / git)
docs/                       # OCR, setup Supabase, SQL
scripts/
  release.mjs               # npm run release (auto patch/minor/major)
  bump-version.mjs          # npm run bump (secours)
  generate-release-notes.mjs
  copy-pdf-worker.mjs       # copie pdf.worker vers public/
  write-web-release-files.mjs
public/
  index.html                # meta PWA + enregistrement SW
  manifest.json
  logo192.png / logo512.png
  sw.js
  version.json              # version déployée, lue sans cache
```

Frontières :

1. `domain/` n’importe que `domain/`, `types/` et `utils/`.
2. `parsing/`, `import/` et `ocr/` n’importent pas `app/`, `components/` ni `state/`.
3. `import/` et `ocr/` consomment `parsing/` et `domain/` ; `import/` n’importe plus `ocr/parseOcrText`.
4. `app/` orchestre les écrans ; un helper de route (`firstSearchParam`) vit dans `utils/`, pas dans `domain/`.

Le script Python `scripts/fixtures/make-releve-lbp-fictif.py` régénère le PDF Banque Postale fictif ; il n’est pas requis pour `npm test` (le PDF est déjà commité).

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

Prérequis navigateur : `manifest.json` + icônes (déjà dans `public/`). Le service worker (`sw.js`) s’enregistre depuis `public/index.html` (cache réseau-first léger, pas de cache agressif). L’app compare sa version à `/srs/version.json` : une nouvelle version affiche un bandeau interne pour recharger, puis revient sur la page en cours.

## Déploiement web (GitHub Pages)

Chaque push sur `main` lance le workflow [Deploy GitHub Pages](.github/workflows/deploy-github-pages.yml) :

1. `npm ci`
2. `npm run typecheck`, `npm run lint`, `npm test`
3. `npm run build:web` (`expo export --platform web` → dossier `dist/`)
4. copie `index.html` → `404.html` (fallback SPA) + `.nojekyll`
5. publication de `dist/` via GitHub Actions Pages

Config importante :

- `experiments.baseUrl` = `/srs` dans `app.json` (sous-chemin `https://karma-yrb.github.io/srs/`)
- `web.output` = `single` (SPA / PWA)
- chemins PWA (`manifest`, `sw.js`, `startUrl` / `scope`) alignés sur `/srs/`

Pages Source du dépôt : **GitHub Actions**. Déclenchement manuel possible via *Actions → Deploy GitHub Pages → Run workflow*.

## Autres commandes

```bash
npm run typecheck
npm run lint
npm test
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

## Flux import / OCR (MVP)

1. Onglet **Preuves** → **Ajouter une preuve**
2. Choisir le type, puis **Importer** une ou plusieurs images, `.xlsx` / `.xls` et/ou PDF — caméra native en option
3. Extraire → OCR pour les images, parse Excel / PDF → champs préremplis (date, montant, intitulé)
4. Corriger puis valider (obligatoire) → purge du texte brut ; fichiers sources non conservés
5. Après validation, deux suites possibles (même enregistrement) :
   - **Valider puis lier à un soin** → écran de rattachement immédiat
   - **Valider sans lier (à classer)** → file **à classer** dans Preuves, à lier plus tard
   - **Écarter** → retire la ligne du lot sans la conserver comme opération (confirmation modale), puis enchaîne la suivante
6. Rattacher à un soin existant, créer le soin, ou reporter

Détail : [docs/processus-ocr.md](docs/processus-ocr.md).

Sur **web**, l’import Excel et PDF textuel fonctionne réellement ; les images passent par le fallback OCR navigateur. Un **relevé CPAM** (image démo ou PDF texte) est découpé en actes avec intitulé propre et **montant versé**.

## Modifier / supprimer

Sur Preuves (file à classer + preuves enregistrées), Soins, Remboursements et Virements :

- **Modifier** ouvre un écran d’édition (date, montant, libellé, type, lien soin, etc.)
- **Supprimer** demande une confirmation (dialog navigateur sur web)
- Suppression d’un soin : remboursements liés retirés, preuves remises « à classer », liens virement nettoyés (pas d’orphelins cassés)

## UI web

- Contenu centré (max ~960px) sur grand écran
- Navigation latérale desktop ; barre d’onglets en bas sur mobile web
- Écran Preuves : bouton **Importer** (images + Excel + PDF, multi), pas de caméra web

## Limites connues

- OCR dans le navigateur = **fallback démo**, pas d’extraction réelle des pixels
- Caméra web non proposée (bouton **Importer** : images + Excel + PDF)
- Excel : première feuille ; en-têtes FR/EN reconnus (`date`, `montant`, `intitulé` / `libellé`, …) sinon heuristique cellule par cellule
- PDF : couche texte uniquement (scans image-only = échec **par fichier** ; les autres PDF du lot restent importés)
- Service worker minimal : utile pour l’installabilité / offline léger ; ne remplace pas une app native. Une mise à jour se propose dans l’app (pas de fenêtre système) et le rechargement conserve la route.
- Persistance : snapshot local `srs.v1` (ProofStore complet) + sync cloud optionnelle Supabase (`app_snapshots` + magic link). Sans `EXPO_PUBLIC_SUPABASE_*`, sync désactivée. Setup : [docs/supabase-setup.md](docs/supabase-setup.md)

## Versioning produit

Source de vérité : **`package.json` → `version`** (semver), alignée avec :

- `app.json` → `expo.version`
- `src/version.ts` → `APP_VERSION` (affichage UI) ; notes chargées à l’ouverture de `/notes`
- `CHANGELOG.md` (notes humaines)

Dans l’app, le numéro **vX.Y.Z** apparaît à côté de **SRS** (nav latérale et en-tête d’écran). Un clic ouvre la page **Notes de version** (`/notes` → [https://karma-yrb.github.io/srs/notes](https://karma-yrb.github.io/srs/notes)).

**Préférence Project** : bump à chaque livraison visible ; push direct `main` (pas de PR) ; Pages se déploie ensuite.

### Convention de commits (Conventional Commits)

Préfixe obligatoire pour piloter le bump automatique :

| Préfixe | Bump | Exemple |
| --- | --- | --- |
| `feat:` / `feat(scope):` | **minor** | `feat(ocr): extraire le numéro AM` |
| `fix:` / `perf:` / `refactor:` / `style:` | **patch** | `fix(ui): coller Modifier sur la ligne meta` |
| `feat!:` / `fix!:` / `BREAKING CHANGE:` dans le corps | **major** | `feat!: nouveau modèle de données` |
| `chore:` / `docs:` / `ci:` / `test:` / `build:` | **aucun** | `chore: ignorer dist local` |

Règles :

- une intention par commit, sujet clair (l’historique doit se lire sans le diff) ;
- les commits `Bump X.Y.Z : …` sont produits par la release — ne pas les écrire à la main ;
- sans préfixe conventional, le script applique une heuristique FR (`Corriger…` → patch, `Ajouter…` → minor, etc.) : préférer quand même les préfixes ci-dessus.

### Release automatique (recommandé)

```bash
# Voir la décision sans modifier les fichiers
npm run release -- --dry-run

# Après les commits de livraison, sur main propre :
npm run typecheck && npm run lint
npm run release -- --push
# → déduit patch|minor|major, met à jour notes + CHANGELOG,
#   commit « Bump X.Y.Z : … », push main → GitHub Pages
```

Autres modes :

```bash
npm run release -- --yes      # bump les fichiers seulement (sans commit)
npm run release -- --check    # exit 1 s’il reste des commits à releaser
```

Le workflow GitHub **Auto release** (`.github/workflows/auto-release.yml`) sert de filet : sur push `main` non-`Bump`, s’il reste des commits visibles non releasés, il bump, push, et redéploie Pages (car `GITHUB_TOKEN` ne relance pas les autres workflows).

### Bump manuel (secours)

```bash
npm run bump -- patch --summary "…" --notes "UI: …"
npm run bump -- minor --summary "…"
npm run bump -- 0.2.0 --summary "…" --notes "Web: …"
```

## Remotes

Ce projet peut vivre sur Origin (Cloud Agent) et sur GitHub. L'historique Git est partagé.
