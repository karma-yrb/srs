# Processus OCR + import Excel / PDF

Décision : **extraction dès le départ** (OCR image, parse Excel ou PDF textuel), avec validation humaine.

## Flux utilisateur

1. Choisir le **bénéficiaire actif** (profils prénom/nom).
2. Pour un **ticket ou une photo de dépense**, choisir la **catégorie** : **Consultation** ou **Pharmacie**. Un relevé CPAM mensuel n’utilise pas cet interrupteur.
3. Ajouter une preuve (paiement, relevé CPAM, relevé mutuelle, virement banque).
4. **Importer** une ou plusieurs images, Excel (`.xlsx` / `.xls`) et/ou PDF — **même bouton**, sélection multiple.
5. Lancer l’extraction (OCR et/ou lecture tableur / PDF) — les lignes **matchant le bénéficiaire actif** sont traitées ; pour une dépense, **seules les lignes de la catégorie choisie**. Un relevé CPAM conserve consultations, pharmacie et retenues négatives du même lot. **Chaque fichier est traité indépendamment** : un PDF illisible n’annule pas le reste du lot ; les lignes OK sont gardées et les échecs listés (nom + raison).
6. Valider / corriger les champs extraits (date, montant, intitulé).
7. En cas de **doublon** (même type de preuve, même date, même montant, même intitulé, même bénéficiaire) : alerte visible — **ignorer** ou **conserver volontairement** (jamais de blocage silencieux, jamais de suppression à l’extraction).
8. Choisir la suite après validation (voir ci-dessous).
9. Mettre à jour la timeline :
   `paye → cpam_annonce → cpam_vire → mutuelle_annonce → mutuelle_vire → clos`
   Ce statut reste stocké, mais la Synthèse ne le lit plus. Le détail d’un soin
   lit des cases indépendantes : payé (date, montant, ou tiers payant et reste
   payé), CPAM (annoncé le, montant, virement reçu le), mutuelle (annoncée le,
   montant, virement reçu le), reste à charge annoncé et confirmé (seulement les
   parts dont le virement est lié), et ce qui manque. **Soldé** est calculé :
   payé connu, parts attendues connues, virements liés. Une part CPAM réglée au
   praticien (tiers payant) ou nette à 0 € n’attend aucun virement. Sans part
   mutuelle ou CPAM, le soin n’est soldé qu’après confirmation « Aucune part due »
   sur la part manquante. Une part liée ou un tiers payant l’emporte sur ce choix.

## Doublons

Critère : **même type de preuve** + **même date** + **même montant** + **même intitulé** + **même référence** si les deux sont renseignées, pour le **bénéficiaire actif**. Une dépense n’est pas un doublon d’une ligne CPAM, mutuelle ou virement. L’intitulé est comparé sans tenir compte de la casse, des accents ni de la ponctuation.

Pour une **retenue différée** CPAM (franchise ou participation prélevée plus tard), le **numéro d’opération** entre parenthèses entre aussi dans la comparaison lorsqu’il est lu des deux côtés. Deux numéros différents : ce ne sont pas des doublons. Le même numéro : l’alerte reste. Un numéro absent reste compatible avec un ancien enregistrement. Les consultations et les pharmacies gardent la règle précédente. Les franchises à retenir et les honoraires de dispensation n’affichent pas ce numéro sur le relevé : leur comparaison ne change pas.

- À l’**import** : si des lignes du lot correspondent déjà à des preuves existantes du même type (ou se répètent dans ces fichiers), une modal interne liste les lignes retenues, avec la cause (**déjà enregistrée** ou **déjà vue dans ces fichiers**). Au-delà de 8 lignes, le reliquat est annoncé. L’extraction ne retire aucune ligne en silence.
- À la **validation** : bandeau d’alerte + badge ; actions **Ignorer ce doublon** (statut `ignoree`) ou **Conserver quand même** (confirmation explicite).
- Liste **Preuves** : badge « Doublon » sur les lignes concernées.
- **Saisie sans fichier** : l’enregistrement est refusé seulement face à une preuve du même type.

## Valider une ligne

Sur l’écran **Valider l’extraction** :

### Dépenses engagées (`paiement_soin`)

| Action | Effet |
| --- | --- |
| **Valider** (action principale ; **Conserver et créer le soin** si doublon) | Enregistre date, montant, intitulé, catégorie et tags, **purge** le texte source, et **crée directement le soin de référence**. Puis **enchaîne** la ligne suivante du lot (ou retour **Preuves**). |
| **Rattacher à un soin existant** (option secondaire) | Même enregistrement → ouvre **Rattacher au soin** pour choisir un soin déjà créé. |
| **Ignorer cette ligne** | **Retire** la ligne du lot **sans** créer de preuve ni de soin. Puis **enchaîne** (ou retour **Preuves**). |

### Autres types (CPAM, mutuelle, virement)

| Action | Effet |
| --- | --- |
| **Valider et rattacher à un soin** (ou **Conserver et rattacher** si doublon) | Enregistre date, montant, intitulé (+ réf / type / bénéficiaire) et **purge** le texte source → ouvre **Rattacher au soin**. Après le choix, **enchaîne** la ligne suivante du lot s’il en reste. |
| **Valider sans rattacher** (ou **Conserver sans rattacher** si doublon) | Même enregistrement → ligne dans la file **à classer**, puis **enchaîne** (ou retour **Preuves**). |
| **Ignorer cette ligne** | **Retire** la ligne du lot **sans** la conserver. Puis **enchaîne** (ou retour **Preuves**). |

**Lot multi-lignes** : chaque ligne extraite est validée / traitée **une par une**. On ne revient à Preuves (résultats / files) qu’une fois toutes les lignes `a_valider` du lot traitées.

## Minimisation des données

- Pendant la validation : le texte source peut être affiché pour aider à corriger.
- **Après validation** : pas de `rawText`, pas d’URI / octets d’image, d’Excel ou de PDF — uniquement date, montant, intitulé, type, lien soin, **id bénéficiaire** (et référence opérationnelle si utile). Pour un relevé Ameli, les colonnes de calcul et le lot de versement (champs optionnels) restent aussi.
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
- lignes **réglé le …** : jamais une ligne à valider ni un virement ; sous un acte **hors pharmacie** (ex. MAJO ACTE UNIQUE / MAU), le **bloc entier** est exclu ; sous un groupe pharmacie, les actes restent ;
- sections **`pour [prénom] né(e) le …`** : ne garder que le bloc du **bénéficiaire actif** ; les autres « pour » sont ignorés ;
- **multi-pages** : ne garder que le corps sous « Voici le détail des versements… » (re-coupé à chaque page) ; en-têtes/pieds (n° page, logo, assuré social, NIR, « Pour toute démarche », adresses) ignorés ; un acte page N + « réglé le » page N+1 reste le même bloc ;
- **codes Ameli** : quantité / coefficient dans les parenthèses (`2 HD7`, `AMI 1.5`, `B 136.0`) ; `PFT` = participation forfaitaire à retenir ; franchises différées `PHARMACIE pour … né(e) le` sous « vos remboursements » ;
- champs structurés persistés à l’import (`schemaVersion: 1`, optionnels) : **montant payé**, **base**, **taux**, **partie** (`remboursements` / `pour information`), **rôle** (versement à l’assuré, retenue prélevée, retenue constatée, acte d’information), **date de versement**, **total du lot**, et **numéro d’opération** des retenues différées ;
- totaux `le JJ/MM/AAAA : X euro(s)` enregistrés sur le lot d’import, hors des lignes à valider ; les lignes « vos remboursements » portent la date et le montant du total ;
- les snapshots antérieurs, sans ces champs, restent lisibles ; les montants déjà saisis ne sont pas réécrits ;
- PII (nom, adresse, date de naissance) **ignorées** ;
- **pas de filtre** Consultation / Pharmacie : le relevé mensuel mélange les deux familles dans le même lot de versement ;
- retenues **négatives** conservées (validation et import Excel CPAM).

### Extrait bancaire (virements CPAM)

Pour `virement_banque`, un parseur dédié (`src/ocr/parseBanqueReleve.ts`) lit un extrait type Banque Postale (date JJ/MM, libellé, crédit) **et** un tableau Date / Crédit / Libellé (dates JJ/MM ou JJ/MM/AAAA) :

- ne garde que les crédits **VIREMENT DE CPAM** ou **VIREMENT INSTANTANE** + **Remboursements CPAM** ;
- ignore cotisations, virements perso, remises de chèques ;
- stocke **date, montant, intitulé** seulement (pas de références bancaires ni de noms) ;
- Excel : si le layout Banque Postale est reconnu mais le parse dédié est vide, repli sur les colonnes du tableur ;
- N lignes possibles (3, 4, 5…) ;
- à la validation : suggestions (modal interne) — d’abord le total de versement Ameli (montant égal, crédit le jour du versement ou jusqu’à 10 jours après), sinon lignes / totaux du relevé CPAM déjà importé, sinon heuristique soin (ex. 23 € → ~16,10 €), sinon libellé probable. Un crédit antérieur au versement, ou après le 10e jour, n’est pas proposé. Un versement à 0,00 € n’attend pas de crédit. Pas d’auto-lien. Un virement peut regrouper plusieurs actes. Le choix manuel d’un soin reste possible hors de cette fenêtre.

## Règle métier

- Relevé ameli / mutuelle = **annoncé**
- Virement bancaire = **confirmé**
- Reste à charge = payé − CPAM confirmée − mutuelle confirmée

## Lots

Une capture, une feuille Excel ou un PDF peut contenir plusieurs lignes. Après l’extraction, la validation ouvre la **première** ligne ; chaque action (valider / rattacher / ignorer / annuler) **enchaîne** automatiquement la suivante du même lot. Pour un **paiement**, Valider crée le soin tout de suite ; les autres types passent encore par le rattachement. Les lignes volontairement laissées sans soin restent dans la file « à classer » ; les lignes écartées ne sont pas conservées.
