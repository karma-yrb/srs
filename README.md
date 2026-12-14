# Suivi remboursements santé

Application mobile Expo + React Native + TypeScript pour suivre et recouper :

- soins / consultations payés
- remboursements CPAM
- remboursements mutuelle
- virements bancaires reçus
- reste à charge final

Objectif métier : un tableau de bord du type **soin → CPAM → mutuelle → banque → reste à charge**.

## Stack

- Expo SDK 58
- React Native
- TypeScript
- Expo Router (`src/app/`)

Le dépôt est un Git classique, exportable plus tard vers GitHub sans perte d'historique.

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

Autres commandes utiles :

```bash
npm run typecheck
npm run lint
npm run android
npm run ios
npm run web
```

## État actuel

Base simple avec :

- modèle de données typé
- calcul du reste à charge
- données d'exemple locales
- navigation à 4 onglets

Pas encore de persistance locale, d'import PDF/CSV, ni de connexion bancaire/mutuelle.

## Migration GitHub plus tard

Quand un dépôt GitHub vide existera :

```bash
git remote add github <url-github>
git push -u github main
```

L'historique Git Origin partira avec.
