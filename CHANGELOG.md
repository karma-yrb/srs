# Changelog

Toutes les notes de version notables de SRS sont documentées ici.

Le format s’inspire de [Keep a Changelog](https://keepachangelog.com/fr/1.1.0/),
et le projet suit le [Semantic Versioning](https://semver.org/lang/fr/).

La source de vérité du numéro est `package.json` (alignée avec `app.json` et
`src/version.ts`). L’UI lit `APP_VERSION` + `src/release-notes.json`
(généré depuis ce fichier via `scripts/generate-release-notes.mjs`).

## [0.53.0] — 2026-12-26

Fonctionnalités : appliquer l’ordre prioritaire après import et dans les écrans Preuves, Valider et Rattacher · trier la file de validation et de rattachement par priorité (1 à 4).

### Fonctionnalités

- preuves: appliquer l’ordre prioritaire après import et dans les écrans Preuves, Valider et Rattacher
- preuves: trier la file de validation et de rattachement par priorité (1 à 4)

## [0.52.0] — 2026-12-26

Fonctionnalités : proposer le soin des retenues à la validation et liste complète sur demande · calcul du net CPAM après rattachement confirmé d’une retenue · rapprochement déterministe des retenues immédiates et différées.

### Fonctionnalités

- preuves: proposer le soin des retenues à la validation et liste complète sur demande
- cpam: calcul du net CPAM après rattachement confirmé d’une retenue
- cpam: rapprochement déterministe des retenues immédiates et différées

## [0.51.5] — 2026-12-25

ne pas traiter comme doublons les lignes d’un même relevé.

### Correctifs

- cpam: ne pas traiter comme doublons les lignes d’un même relevé

## [0.51.4] — 2026-12-25

Correctifs : découper useImportProofBatch par type de fichier · extraire bandeaux et calculs de valider puis lier.

### Refactoring

- import: découper useImportProofBatch par type de fichier
- preuves: extraire bandeaux et calculs de valider puis lier

## [0.51.3] — 2026-12-25

Correctifs : brancher ConfirmDialog sur ConfirmModal déplacé · ranger l’UI en primitives et widgets métier · ranger les modules métier par sujet….

### Refactoring

- components: brancher ConfirmDialog sur ConfirmModal déplacé
- components: ranger l’UI en primitives et widgets métier
- domain: ranger les modules métier par sujet
- state: extraire le boot snapshot et le CRUD de listes
- display: sortir les libellés d’écran du domaine
- import: réutiliser signedCalendarDays pour la date carte
- parsing: extraire les extracteurs et la lecture Excel
- utils: sortir firstSearchParam du domaine

### Performance

- n’embarquer que la police d’icônes Ionicons
- charger l’historique des notes seulement sur /notes
- pwa: ne plus précacher logo512 à l’installation
- compresser les PNG PWA et les icônes Expo

## [0.51.2] — 2026-12-24

distinguer les retenues différées par leur numéro d’opération.

### Correctifs

- cpam: distinguer les retenues différées par leur numéro d’opération

## [0.51.1] — 2026-12-24

ne comparer les doublons qu’au même type de preuve.

### Correctifs

- preuves: ne comparer les doublons qu’au même type de preuve

## [0.51.0] — 2026-12-24

éclater un lot Plusieurs soins quand le détail par soin est saisi.

### Fonctionnalités

- mutuelle: éclater un lot Plusieurs soins quand le détail par soin est saisi

## [0.50.0] — 2026-12-24

confirmer qu’aucune part CPAM n’est due.

### Fonctionnalités

- cpam: confirmer qu’aucune part CPAM n’est due

## [0.49.0] — 2026-12-24

saisir sans fichier une dépense, un remboursement ou un virement.

### Fonctionnalités

- saisie: saisir sans fichier une dépense, un remboursement ou un virement

## [0.48.0] — 2026-12-24

rendre corrigeable la date de versement Ameli à la validation.

### Fonctionnalités

- cpam: rendre corrigeable la date de versement Ameli à la validation

## [0.47.0] — 2026-12-24

Fonctionnalités : avertir d'un relevé Ameli incomplet à la validation · relancer le déploiement Pages de 0.46.0.

### Fonctionnalités

- cpam: avertir d'un relevé Ameli incomplet à la validation

## [0.46.0] — 2026-12-24

exclure les lignes Smartphon (SumUp *Smartphon / Home Smartphon).

### Fonctionnalités

- import: exclure les lignes Smartphon (SumUp *Smartphon / Home Smartphon)

## [0.45.0] — 2026-12-24

exclure les lignes LEMOINE LUDOVIC et garder un débit boutique en catégorie santé à confirmer.

### Fonctionnalités

- import: exclure les lignes LEMOINE LUDOVIC et garder un débit boutique en catégorie santé à confirmer

## [0.44.0] — 2026-12-24

Fonctionnalités : couvrir un relevé PDF La Banque Postale fictif (épargne ignorée, bascule d'année) · lire le relevé PDF La Banque Postale par colonnes Débit/Crédit, compte courant seul.

### Fonctionnalités

- import: lire le relevé PDF La Banque Postale par colonnes Débit/Crédit, compte courant seul

## [0.43.0] — 2026-12-24

lire l'export La Banque Postale Date · Libellé · Montant (crédits CPAM et mutuelle).

### Fonctionnalités

- import: lire l'export La Banque Postale Date · Libellé · Montant (crédits CPAM et mutuelle)

## [0.42.0] — 2026-12-24

Fonctionnalités : détailler chaque soin avec dates, virements CPAM et mutuelle séparés, reste annoncé et confirmé · calculer « soldé » par soin, en cases payé, CPAM, mutuelle indépendantes.

### Fonctionnalités

- synthese: détailler chaque soin avec dates, virements CPAM et mutuelle séparés, reste annoncé et confirmé
- synthese: calculer « soldé » par soin, en cases payé, CPAM, mutuelle indépendantes

## [0.41.0] — 2026-12-24

Fonctionnalités : présenter l'import d'exports bancaires (CPAM, mutuelle, Macif ignorée) · couvrir export bancaire, Macif, actes CPAM de référence et virements mutuelle · rapprocher virements mutuelle et actes CPAM réglés au praticien, replier les pistes faibles….

### Fonctionnalités

- preuves: présenter l'import d'exports bancaires (CPAM, mutuelle, Macif ignorée)
- preuves: rapprocher virements mutuelle et actes CPAM réglés au praticien, replier les pistes faibles
- import: lire les exports d'opérations bancaires et ignorer les lignes Macif

## [0.40.0] — 2026-12-22

séparer Date des soins et Date du virement.

### Fonctionnalités

- mutuelle: séparer Date des soins et Date du virement

## [0.39.4] — 2026-12-22

lire les retenues différées, G + PC, CNPMCS et PHN sans versé.

### Correctifs

- ocr: lire les retenues différées, G + PC, CNPMCS et PHN sans versé

## [0.39.3] — 2026-12-21

ne garder que les paiements de l’étape 1.

### Correctifs

- purge: ne garder que les paiements de l’étape 1

## [0.39.2] — 2026-12-20

aligner le filtre sur l’accordéon de la Synthèse.

### Correctifs

- soins: aligner le filtre sur l’accordéon de la Synthèse

## [0.39.1] — 2026-12-20

limiter les suggestions aux fenêtres de 5 et 10 jours.

### Correctifs

- rapprochement: limiter les suggestions aux fenêtres de 5 et 10 jours

## [0.39.0] — 2026-12-20

enregistrer automatiquement les lignes CPAM pour information.

### Fonctionnalités

- preuves: enregistrer automatiquement les lignes CPAM pour information

## [0.38.2] — 2026-12-19

afficher le net du lot dans l’en-tête de rattachement.

### Correctifs

- preuves: afficher le net du lot dans l’en-tête de rattachement

## [0.38.1] — 2026-12-19

republier main après le bump et aligner version.json.

### Correctifs

- ci: republier main après le bump et aligner version.json

## [0.38.0] — 2026-12-19

détecter une nouvelle version et recharger sur la même page.

### Fonctionnalités

- pwa: détecter une nouvelle version et recharger sur la même page

## [0.37.2] — 2026-12-19

afficher le net du lot sans le comparable hors retenues.

### Correctifs

- preuves: afficher le net du lot sans le comparable hors retenues

## [0.37.1] — 2026-12-19

garder la sélection lisible et le détail utilisable sur mobile.

### Correctifs

- synthese: garder la sélection lisible et le détail utilisable sur mobile

## [0.37.0] — 2026-12-19

replier le filtre, calmer les couleurs et stabiliser la sélection.

### Fonctionnalités

- synthese: replier le filtre, calmer les couleurs et stabiliser la sélection

## [0.36.0] — 2026-12-19

purger CPAM, mutuelle et virements en gardant les dépenses.

### Fonctionnalités

- donnees: purger CPAM, mutuelle et virements en gardant les dépenses

## [0.35.0] — 2026-12-19

sommer les lignes rattachées au lieu d’écraser le montant CPAM.

### Fonctionnalités

- cpam: sommer les lignes rattachées au lieu d’écraser le montant CPAM

## [0.34.0] — 2026-12-19

afficher dates, calcul en accordéon et écarter les lignes pour information.

### Fonctionnalités

- cpam: afficher dates, calcul en accordéon et écarter les lignes pour information

## [0.33.0] — 2026-12-19

suggérer le virement bancaire sur le total de versement Ameli.

### Fonctionnalités

- cpam: suggérer le virement bancaire sur le total de versement Ameli

## [0.32.0] — 2026-12-19

persister le lot de versement Ameli dans le snapshot.

### Fonctionnalités

- cpam: persister le lot de versement Ameli dans le snapshot

## [0.31.0] — 2026-12-19

extraire payé, base, taux, partie, rôle et totaux de versement.

### Fonctionnalités

- cpam: extraire payé, base, taux, partie, rôle et totaux de versement

## [0.30.2] — 2026-12-19

importer un relevé Ameli sans amputer le lot de versement.

### Correctifs

- cpam: importer un relevé Ameli sans amputer le lot de versement

## [0.30.1] — 2026-12-19

lire les extraits Excel tabulaires CPAM.

### Correctifs

- virements: lire les extraits Excel tabulaires CPAM

## [0.30.0] — 2026-12-18

extraire les crédits CPAM d’un extrait et suggérer le rattachement.

### Fonctionnalités

- virements: extraire les crédits CPAM d’un extrait et suggérer le rattachement

## [0.29.0] — 2026-12-18

Thème 2 Pastel vivant appliqué à toute l’app web.

### UI

- thème Pastel vivant : fond multi-pastel, surfaces claires, icônes vivantes
- couleurs par étape : 1 Dépenses, 2 Annoncés (CPAM / Mutuelle), 3 Virements
- filtres et pastilles catégories / tags colorés et lisibles
- Modifier orange ; vert réservé à la validation

## [0.28.1] — 2026-12-17

libellé « Importer le fichier Excel » sur l’import mutuelle.

### UI

- libellé « Importer le fichier Excel » sur l’import mutuelle

## [0.28.0] — 2026-12-17

modèle Excel téléchargeable + import strict.

### Fonctionnalités

- mutuelle: modèle Excel téléchargeable + import strict

## [0.27.2] — 2026-12-17

fixture Ameli nov 2026 réelle + parseur (codes qty/PFT, chrome, franchises différées).

### Correctifs

- ocr: fixture Ameli nov 2026 réelle + parseur (codes qty/PFT, chrome, franchises différées)

## [0.27.1] — 2026-12-17

Correctifs : relevé Ameli multi-pages (détail versements + chrome) · exclure blocs CPAM réglé le et sections hors bénéficiaire actif.

### Correctifs

- ocr: relevé Ameli multi-pages (détail versements + chrome)
- ocr: exclure blocs CPAM réglé le et sections hors bénéficiaire actif

## [0.27.0] — 2026-12-17

Fonctionnalités : ne plus suggérer un soin déjà lié (anti multi) · date en évidence et matching catégories/tags · suggestions uniquement complémentaires du parcours.

### Correctifs

- rattachement: ne plus suggérer un soin déjà lié (anti multi)

### Fonctionnalités

- rattachement: date en évidence et matching catégories/tags
- rattachement: suggestions uniquement complémentaires du parcours

## [0.26.0] — 2026-12-17

étapes parcours alignées menu, layout responsive.

### UI

- étapes parcours alignées menu, layout responsive

## [0.25.0] — 2026-12-17

interrupteur étape parcours plus lisible.

### UI

- interrupteur étape parcours plus lisible

## [0.24.0] — 2026-12-17

corriger persistance catégories/tags + UX validation/édition.

### Fonctionnalités

- soins: corriger persistance catégories/tags + UX validation/édition

## [0.23.0] — 2026-12-17

Valider crée directement le soin pour un paiement.

### Fonctionnalités

- import: Valider crée directement le soin pour un paiement

## [0.22.0] — 2026-12-17

menu 1/2/3, import Consultation/Pharmacie et raccourcis Ajouter.

### Fonctionnalités

- parcours: menu 1/2/3, import Consultation/Pharmacie et raccourcis Ajouter

## [0.21.1] — 2026-12-17

contraste du filtre tags sélectionné sur Synthèse/Soins.

### UI

- contraste du filtre tags sélectionné sur Synthèse/Soins

## [0.21.0] — 2026-12-17

catégories obligatoires + tags libres (Design B hybride).

### Fonctionnalités

- soins: catégories obligatoires + tags libres (Design B hybride)

## [0.20.2] — 2026-12-17

exclure le footer de liens CHANGELOG des notes UI.

### Correctifs

- notes: exclure le footer de liens CHANGELOG des notes UI

## [0.20.1] — 2026-12-17

aide sous chaque action Valider + icône (i) → modal.

### UI

- aide sous chaque action Valider + icône (i) → modal

## [0.20.0] — 2026-12-17

Annuler l’import abandonne tout le lot.

### Fonctionnalités

- validation: Annuler l’import abandonne tout le lot

## [0.19.1] — 2026-12-17

libellés d’actions plus clairs sur Valider l’extraction.

### UI

- libellés d’actions plus clairs sur Valider l’extraction

## [0.19.0] — 2026-12-17

historique complet des versions + pagination 25/page.

### Fonctionnalités

- notes: historique complet des versions + pagination 25/page

## [0.18.6] — 2026-12-17

Correctifs : alléger l’écran Valider l’extraction · montants Excel négatifs en valeur absolue.

### UI

- alléger l’écran Valider l’extraction

### Correctifs

- import: montants Excel négatifs en valeur absolue

## [0.18.5] — 2026-12-17

committer release-notes.json au bump pour l’UI Notes.

### Correctifs

- release: committer release-notes.json au bump pour l’UI Notes

## [0.18.4] — 2026-12-17

neutraliser le faux placeholder de réf CPAM.

### Correctifs

- validation: neutraliser le faux placeholder de réf CPAM

## [0.18.3] — 2026-12-17

ne plus afficher 16,70 comme faux montant prérempli.

### Correctifs

- validation: ne plus afficher 16,70 comme faux montant prérempli

## [0.18.2] — 2026-12-17

ne plus réintroduire les deletes groupés via pull conflit.

### Correctifs

- sync: ne plus réintroduire les deletes groupés via pull conflit

## [0.18.1] — 2026-12-16

Tests anti-régression : affichage montants et filtre Consultation/Pharmacie.

### Tests

- careAmountDisplay (anti-0 €)
- filtre careCategory consultation/pharmacie

## [0.18.0] — 2026-12-16

Fonctionnalités : carte Preuves à classer cliquable vers Preuves · helper confirmDelete · createId UUID · prefs Collapsible hors snapshot.

### Fonctionnalités

- synthese: carte Preuves à classer cliquable vers Preuves

### UI

- helper confirmDelete pour listes et formulaires

### Refactoring

- state: createId via crypto.randomUUID et imports @/

### Documentation

- préférences Collapsible Preuves hors snapshot syncé

## [0.17.1] — 2026-12-16

Correctifs : éviter le conflit de variable notes dans bump-version · couvrir cpamMatching, matchCare, doublons et parseur CPAM · générer RELEASE_NOTES depuis CHANGELOG (12 dernières)….

### Correctifs

- bump: éviter le conflit de variable notes dans bump-version

### Refactoring

- version: générer RELEASE_NOTES depuis CHANGELOG (12 dernières)
- state: appliquer les side-effects de liaison de façon synchrone
- preuves: extraire useImportProofBatch et cartes file/validation
- utils: factoriser normalisation texte, daysBetweenIso et affichage euro

## [0.17.0] — 2026-12-16

compteurs de liste et suppression multi-sélection.

### UI

- compteurs de liste et suppression multi-sélection

## [0.16.0] — 2026-12-16

Fonctionnalités : garde updated_at avant push et signal conflit visible · extraire proofSideEffects pur et useSnapshotSync · déplacer codes nature / tiers payant / catégorie vers domain.

### Fonctionnalités

- sync: garde updated_at avant push et signal conflit visible

### Refactoring

- state: extraire proofSideEffects pur et useSnapshotSync
- domain: déplacer codes nature / tiers payant / catégorie vers domain

## [0.15.1] — 2026-12-16

Corrige les soins « Payé » sans montant : propager amountPaidCents depuis la preuve paiement (seed + sœurs), interdire le statut Payé si montant ≤ 0, réparation soft (relink orphelin + backfill) au chargement du snapshot.

### Correctifs

- Ne plus marquer un soin « Payé » si `amountPaidCents` ≤ 0 (création, rattachement, édition)
- Forcer le report du montant depuis `paiement_soin` (ligne seed et sœurs de réf)
- Propager montant/statut aussi via édition manuelle d’une preuve liée
- Réparation soft au load/hydrate : relier une preuve paiement orpheline unique (date+libellé) et backfill du montant

## [0.15.0] — 2026-12-16

section Validation OCR repliable avec état mémorisé.

### Fonctionnalités

- preuves: section Validation OCR repliable avec état mémorisé

## [0.14.0] — 2026-12-16

sections File à classer et Preuves enregistrées repliables.

### Fonctionnalités

- preuves: sections File à classer et Preuves enregistrées repliables

## [0.13.4] — 2026-12-16

propager le montant payé du paiement_soin et détail Synthèse.

### Correctifs

- soins: propager le montant payé du paiement_soin et détail Synthèse

## [0.13.3] — 2026-12-16

réutiliser careAmountDisplay sur Synthèse, Soins et listes d’édition.

### UI

- réutiliser careAmountDisplay sur Synthèse, Soins et listes d’édition

## [0.13.2] — 2026-12-16

clarifier montants 0 € et resserrer suggestions paiement→soin.

### Correctifs

- preuves: clarifier montants 0 € et resserrer suggestions paiement→soin

## [0.13.1] — 2026-12-16

masquer la bannière lot si plus aucune ligne à valider.

### UI

- masquer la bannière lot si plus aucune ligne à valider

## [0.13.0] — 2026-12-16

lier tickets/honoraires aux groupes réf avec score flou et lot.

### Fonctionnalités

- cpam: lier tickets/honoraires aux groupes réf avec score flou et lot

## [0.12.1] — 2026-12-16

inclure la réf dans la clé de doublon.

### Correctifs

- cpam: inclure la réf dans la clé de doublon

## [0.12.0] — 2026-12-16

Fonctionnalités : persister réf et code nature pour distinguer opérations et médecins · redeploy Pages après correction des secrets Supabase.

### Fonctionnalités

- cpam: persister réf et code nature pour distinguer opérations et médecins

## [0.11.1] — 2026-12-16

Correctifs : fiabiliser EXPO_PUBLIC_* pour le build Pages · injecter les secrets Supabase dans le build Pages d’auto-release.

### Correctifs

- sync: fiabiliser EXPO_PUBLIC_* pour le build Pages

## [0.11.0] — 2026-12-15

persister ProofStore et sync Supabase snapshot.

### Fonctionnalités

- sync: persister ProofStore et sync Supabase snapshot

## [0.10.1] — 2026-12-15

afficher toutes les dates en JJ/MM/AAAA.

### UI

- afficher toutes les dates en JJ/MM/AAAA

## [0.10.0] — 2026-12-15

action Écarter pour retirer une ligne du lot sans l'enregistrer.

### Fonctionnalités

- preuves: action Écarter pour retirer une ligne du lot sans l'enregistrer

## [0.9.2] — 2026-12-15

enchaîner validation et liaison sur chaque ligne du lot.

### Correctifs

- preuves: enchaîner validation et liaison sur chaque ligne du lot

## [0.9.1] — 2026-12-15

import multi-PDF partiel sans bloquer le lot.

### Correctifs

- preuves: import multi-PDF partiel sans bloquer le lot

## [0.9.0] — 2026-12-15

détecter les doublons à l'import et à la validation.

### Fonctionnalités

- preuves: détecter les doublons à l'import et à la validation

## [0.8.1] — 2026-12-15

afficher clairement la date sur Preuves.

### UI

- afficher clairement la date sur Preuves

## [0.8.0] — 2026-12-15

interrupteur Consultation/Pharmacie avant import.

### Fonctionnalités

- preuves: interrupteur Consultation/Pharmacie avant import

## [0.7.1] — 2026-12-15

ignorer les lignes CPAM réglé au destinataire (tiers payant).

### Correctifs

- ocr: ignorer les lignes CPAM réglé au destinataire (tiers payant)

## [0.7.0] — 2026-12-15

parseur relevé CPAM et boutons de validation clarifiés.

### Fonctionnalités

- ocr: parseur relevé CPAM et boutons de validation clarifiés

## [0.6.2] — 2026-12-15

retirer l'avertissement OCR démo web.

### UI

- retirer l'avertissement OCR démo web

## [0.6.1] — 2026-12-15

servir le worker PDF depuis la base /srs/.

### Correctifs

- preuves: servir le worker PDF depuis la base /srs/

## [0.6.0] — 2026-12-15

profils actifs et filtre d'import.

### Fonctionnalités

- beneficiaires: profils actifs et filtre d'import

## [0.5.0] — 2026-12-15

remplacer les confirmations système par des modals internes.

### UI

- remplacer les confirmations système par des modals internes

## [0.4.0] — 2026-12-15

importer PDF et multi-fichiers.

### Fonctionnalités

- preuves: importer PDF et multi-fichiers

## [0.3.0] — 2026-12-15

minimiser les données et importer Excel.

### Fonctionnalités

- preuves: minimiser les données et importer Excel

## [0.2.0] — 2026-12-15

automatiser le bump semver depuis les Conventional Commits.

### Fonctionnalités

- versioning: automatiser le bump semver depuis les Conventional Commits

## [0.1.1] — 2026-12-15

Polish UI des actions Modifier/Supprimer sur les listes.

### UI

- Bouton Modifier en orange (plus de vert, réservé à la validation).
- Actions Modifier/Supprimer collées sur la ligne meta/source (pas de ligne dédiée).
- Titres de cartes lisibles jusqu’à 2 lignes ; meta tronquée si besoin pour garder les pastilles sur une seule ligne mobile.
- Appliqué aux listes Soins, Preuves, Remboursements et Virements.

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
[0.1.1]: https://github.com/karma-yrb/srs/releases/tag/v0.1.1
[0.2.0]: https://github.com/karma-yrb/srs/releases/tag/v0.2.0
[0.3.0]: https://github.com/karma-yrb/srs/releases/tag/v0.3.0
[0.4.0]: https://github.com/karma-yrb/srs/releases/tag/v0.4.0
[0.5.0]: https://github.com/karma-yrb/srs/releases/tag/v0.5.0
[0.6.0]: https://github.com/karma-yrb/srs/releases/tag/v0.6.0
[0.6.1]: https://github.com/karma-yrb/srs/releases/tag/v0.6.1
[0.6.2]: https://github.com/karma-yrb/srs/releases/tag/v0.6.2
[0.7.0]: https://github.com/karma-yrb/srs/releases/tag/v0.7.0
[0.7.1]: https://github.com/karma-yrb/srs/releases/tag/v0.7.1
[0.8.0]: https://github.com/karma-yrb/srs/releases/tag/v0.8.0
[0.8.1]: https://github.com/karma-yrb/srs/releases/tag/v0.8.1
[0.9.0]: https://github.com/karma-yrb/srs/releases/tag/v0.9.0
[0.9.1]: https://github.com/karma-yrb/srs/releases/tag/v0.9.1
[0.9.2]: https://github.com/karma-yrb/srs/releases/tag/v0.9.2
[0.10.0]: https://github.com/karma-yrb/srs/releases/tag/v0.10.0
[0.10.1]: https://github.com/karma-yrb/srs/releases/tag/v0.10.1
[0.11.0]: https://github.com/karma-yrb/srs/releases/tag/v0.11.0
[0.11.1]: https://github.com/karma-yrb/srs/releases/tag/v0.11.1
[0.12.0]: https://github.com/karma-yrb/srs/releases/tag/v0.12.0
[0.12.1]: https://github.com/karma-yrb/srs/releases/tag/v0.12.1
[0.13.0]: https://github.com/karma-yrb/srs/releases/tag/v0.13.0
[0.13.1]: https://github.com/karma-yrb/srs/releases/tag/v0.13.1
[0.13.2]: https://github.com/karma-yrb/srs/releases/tag/v0.13.2
[0.13.3]: https://github.com/karma-yrb/srs/releases/tag/v0.13.3
[0.13.4]: https://github.com/karma-yrb/srs/releases/tag/v0.13.4
[0.14.0]: https://github.com/karma-yrb/srs/releases/tag/v0.14.0
[0.15.0]: https://github.com/karma-yrb/srs/releases/tag/v0.15.0
[0.15.1]: https://github.com/karma-yrb/srs/releases/tag/v0.15.1
[0.16.0]: https://github.com/karma-yrb/srs/releases/tag/v0.16.0
[0.17.0]: https://github.com/karma-yrb/srs/releases/tag/v0.17.0
[0.17.1]: https://github.com/karma-yrb/srs/releases/tag/v0.17.1
[0.18.0]: https://github.com/karma-yrb/srs/releases/tag/v0.18.0
[0.18.1]: https://github.com/karma-yrb/srs/releases/tag/v0.18.1
[0.18.2]: https://github.com/karma-yrb/srs/releases/tag/v0.18.2
[0.18.3]: https://github.com/karma-yrb/srs/releases/tag/v0.18.3
[0.18.4]: https://github.com/karma-yrb/srs/releases/tag/v0.18.4
[0.18.5]: https://github.com/karma-yrb/srs/releases/tag/v0.18.5
[0.18.6]: https://github.com/karma-yrb/srs/releases/tag/v0.18.6
[0.19.0]: https://github.com/karma-yrb/srs/releases/tag/v0.19.0
[0.19.1]: https://github.com/karma-yrb/srs/releases/tag/v0.19.1
[0.20.0]: https://github.com/karma-yrb/srs/releases/tag/v0.20.0
[0.20.1]: https://github.com/karma-yrb/srs/releases/tag/v0.20.1
[0.20.2]: https://github.com/karma-yrb/srs/releases/tag/v0.20.2
[0.21.0]: https://github.com/karma-yrb/srs/releases/tag/v0.21.0
[0.21.1]: https://github.com/karma-yrb/srs/releases/tag/v0.21.1
[0.22.0]: https://github.com/karma-yrb/srs/releases/tag/v0.22.0
[0.23.0]: https://github.com/karma-yrb/srs/releases/tag/v0.23.0
[0.24.0]: https://github.com/karma-yrb/srs/releases/tag/v0.24.0
[0.25.0]: https://github.com/karma-yrb/srs/releases/tag/v0.25.0
[0.26.0]: https://github.com/karma-yrb/srs/releases/tag/v0.26.0
[0.27.0]: https://github.com/karma-yrb/srs/releases/tag/v0.27.0
[0.27.1]: https://github.com/karma-yrb/srs/releases/tag/v0.27.1
[0.27.2]: https://github.com/karma-yrb/srs/releases/tag/v0.27.2
[0.28.0]: https://github.com/karma-yrb/srs/releases/tag/v0.28.0
[0.28.1]: https://github.com/karma-yrb/srs/releases/tag/v0.28.1
[0.29.0]: https://github.com/karma-yrb/srs/releases/tag/v0.29.0
[0.30.0]: https://github.com/karma-yrb/srs/releases/tag/v0.30.0
[0.30.1]: https://github.com/karma-yrb/srs/releases/tag/v0.30.1
[0.30.2]: https://github.com/karma-yrb/srs/releases/tag/v0.30.2
[0.31.0]: https://github.com/karma-yrb/srs/releases/tag/v0.31.0
[0.32.0]: https://github.com/karma-yrb/srs/releases/tag/v0.32.0
[0.33.0]: https://github.com/karma-yrb/srs/releases/tag/v0.33.0
[0.34.0]: https://github.com/karma-yrb/srs/releases/tag/v0.34.0
[0.35.0]: https://github.com/karma-yrb/srs/releases/tag/v0.35.0
[0.36.0]: https://github.com/karma-yrb/srs/releases/tag/v0.36.0
[0.37.0]: https://github.com/karma-yrb/srs/releases/tag/v0.37.0
[0.37.1]: https://github.com/karma-yrb/srs/releases/tag/v0.37.1
[0.37.2]: https://github.com/karma-yrb/srs/releases/tag/v0.37.2
[0.38.0]: https://github.com/karma-yrb/srs/releases/tag/v0.38.0
[0.38.1]: https://github.com/karma-yrb/srs/releases/tag/v0.38.1
[0.38.2]: https://github.com/karma-yrb/srs/releases/tag/v0.38.2
[0.39.0]: https://github.com/karma-yrb/srs/releases/tag/v0.39.0
[0.39.1]: https://github.com/karma-yrb/srs/releases/tag/v0.39.1
[0.39.2]: https://github.com/karma-yrb/srs/releases/tag/v0.39.2
[0.39.3]: https://github.com/karma-yrb/srs/releases/tag/v0.39.3
[0.39.4]: https://github.com/karma-yrb/srs/releases/tag/v0.39.4
[0.40.0]: https://github.com/karma-yrb/srs/releases/tag/v0.40.0
[0.41.0]: https://github.com/karma-yrb/srs/releases/tag/v0.41.0
[0.42.0]: https://github.com/karma-yrb/srs/releases/tag/v0.42.0
[0.43.0]: https://github.com/karma-yrb/srs/releases/tag/v0.43.0
[0.44.0]: https://github.com/karma-yrb/srs/releases/tag/v0.44.0
[0.45.0]: https://github.com/karma-yrb/srs/releases/tag/v0.45.0
[0.46.0]: https://github.com/karma-yrb/srs/releases/tag/v0.46.0
[0.47.0]: https://github.com/karma-yrb/srs/releases/tag/v0.47.0
[0.48.0]: https://github.com/karma-yrb/srs/releases/tag/v0.48.0
[0.49.0]: https://github.com/karma-yrb/srs/releases/tag/v0.49.0
[0.50.0]: https://github.com/karma-yrb/srs/releases/tag/v0.50.0
[0.51.0]: https://github.com/karma-yrb/srs/releases/tag/v0.51.0
[0.51.1]: https://github.com/karma-yrb/srs/releases/tag/v0.51.1
[0.51.2]: https://github.com/karma-yrb/srs/releases/tag/v0.51.2
[0.51.3]: https://github.com/karma-yrb/srs/releases/tag/v0.51.3
[0.51.4]: https://github.com/karma-yrb/srs/releases/tag/v0.51.4
[0.51.5]: https://github.com/karma-yrb/srs/releases/tag/v0.51.5
[0.52.0]: https://github.com/karma-yrb/srs/releases/tag/v0.52.0
[0.53.0]: https://github.com/karma-yrb/srs/releases/tag/v0.53.0
