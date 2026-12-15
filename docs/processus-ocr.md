# Processus OCR + import Excel / PDF

Décision : **extraction dès le départ** (OCR image, parse Excel ou PDF textuel), avec validation humaine.

## Flux utilisateur

1. Choisir le **bénéficiaire actif** (profils prénom/nom).
2. Choisir la **catégorie** : **Consultation** ou **Pharmacie** (interrupteur manuel avant le parseur).
3. Ajouter une preuve (paiement, relevé CPAM, relevé mutuelle, virement banque).
4. **Importer** une ou plusieurs images, Excel (`.xlsx` / `.xls`) et/ou PDF — **même bouton**, sélection multiple.
5. Lancer l’extraction (OCR et/ou lecture tableur / PDF) — **seules les lignes de la catégorie choisie** et **matchant le bénéficiaire actif** sont traitées. **Chaque fichier est traité indépendamment** : un PDF illisible / hors catégorie n’annule pas le reste du lot ; les lignes OK sont gardées et les échecs listés (nom + raison).
6. Valider / corriger les champs extraits (date, montant, intitulé).
7. En cas de **doublon** (même date + montant + intitulé normalisé, même bénéficiaire) : alerte visible — **ignorer** ou **conserver volontairement** (jamais de blocage silencieux).
8. Choisir la suite après validation (voir ci-dessous).
9. Mettre à jour la timeline :
   `paye → cpam_annonce → cpam_vire → mutuelle_annonce → mutuelle_vire → clos`

## Doublons

Critère : **même date** + **même montant** + **même intitulé** (normalisé : casse, accents, ponctuation) pour le **bénéficiaire actif**.

- À l’**import** : si des lignes du lot correspondent déjà à des preuves existantes (ou se dupliquent entre elles), une modal avertit avant d’ouvrir la validation.
- À la **validation** : bandeau d’alerte + badge ; actions **Ignorer ce doublon** (statut `ignoree`) ou **Conserver quand même** (confirmation explicite).
- Liste **Preuves** : badge « Doublon » sur les lignes concernées.

## Valider une ligne : les 3 actions

Sur l’écran **Valider l’extraction** :

| Action | Effet |
| --- | --- |
| **Valider puis lier à un soin** (ou **Conserver puis lier** si doublon) | Enregistre date, montant, intitulé (+ réf / type / bénéficiaire) et **purge** le texte source → ouvre **Rattacher au soin**. Après le choix, **enchaîne la ligne suivante du même lot** s’il en reste. |
| **Valider sans lier (à classer)** (ou **Conserver sans lier** si doublon) | Même enregistrement → ligne dans la file **à classer**, puis **enchaîne la ligne suivante du lot** (ou retour **Preuves** si c’était la dernière). |
| **Écarter** | **Retire** la ligne du lot **sans** la conserver comme opération / preuve (confirmation modale). Puis **enchaîne** la ligne suivante du lot (ou retour **Preuves**). |

**Lot multi-lignes** : chaque ligne extraite est validée / liée / écartée **une par une**. On ne revient à Preuves (résultats / files) qu’une fois toutes les lignes `a_valider` du lot traitées.

Valider (lier ou non) ne crée pas automatiquement un soin ni un remboursement tant que vous n’avez pas lié (ou créé) un soin sur l’écran suivant / depuis la file.

## Minimisation des données

- Pendant la validation : le texte source peut être affiché pour aider à corriger.
- **Après validation** : pas de `rawText`, pas d’URI / octets d’image, d’Excel ou de PDF — uniquement date, montant, intitulé, type, lien soin, **id bénéficiaire** (et référence opérationnelle si utile).
- Les aperçus locaux sur l’écran d’ajout sont jetés dès la navigation vers la validation.

## Formats

| Format | Traitement |
| --- | --- |
| Image | OCR natif (dev build) ou fallback démo (web) |
| Excel | Première feuille ; en-têtes FR/EN ou heuristique ligne à ligne |
| PDF | Couche texte via PDF.js ; scans image-only → échec **par fichier** (le reste du lot continue) |

### Relevé CPAM

Pour `releve_cpam`, un parseur dédié (`src/ocr/parseCpamReleve.ts`) lit le tableau ameli :

- **intitulé** propre (`PHARMACIE (PH7)`, `HONOR. DISPENS. (HD7)`, …) ;
- **montant** = colonne **montant versé** (pas le payé, pas le total « réglé le ») ;
- codes **PH7 / HD7 / HDR / FRT** (FRT négatif, date héritée de la ligne précédente) ;
- lignes **réglé le …** et PII (nom, adresse, date de naissance) **ignorées** ;
- filtre manuel **Pharmacie** = uniquement PH7 / HD7 / HDR / FRT ; **Consultation** = les autres actes.

## Règle métier

- Relevé ameli / mutuelle = **annoncé**
- Virement bancaire = **confirmé**
- Reste à charge = payé − CPAM confirmée − mutuelle confirmée

## Lots

Une capture, une feuille Excel ou un PDF peut contenir plusieurs lignes. Après l’extraction, la validation ouvre la **première** ligne ; chaque action (valider + lier / sans lier / écarter / ignorer doublon) **enchaîne** automatiquement la suivante du même lot. Les lignes volontairement laissées sans soin restent dans la file « à classer » ; les lignes écartées ne sont pas conservées.
