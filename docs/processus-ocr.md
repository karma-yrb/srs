# Processus OCR + import Excel / PDF

Décision : **extraction dès le départ** (OCR image, parse Excel ou PDF textuel), avec validation humaine.

## Flux utilisateur

1. Choisir le **bénéficiaire actif** (profils prénom/nom).
2. Ajouter une preuve (paiement, relevé CPAM, relevé mutuelle, virement banque).
3. **Importer** une ou plusieurs images, Excel (`.xlsx` / `.xls`) et/ou PDF — **même bouton**, sélection multiple.
4. Lancer l’extraction (OCR et/ou lecture tableur / PDF) — **seules les lignes matchant le bénéficiaire actif** sont traitées.
5. Valider / corriger les champs extraits (date, montant, intitulé).
6. Rattacher aux soins du bénéficiaire actif.
7. Mettre à jour la timeline :
   `paye → cpam_annonce → cpam_vire → mutuelle_annonce → mutuelle_vire → clos`

## Minimisation des données

- Pendant la validation : le texte source peut être affiché pour aider à corriger.
- **Après validation** : pas de `rawText`, pas d’URI / octets d’image, d’Excel ou de PDF — uniquement date, montant, intitulé, type, lien soin, **id bénéficiaire** (et référence opérationnelle si utile).
- Les aperçus locaux sur l’écran d’ajout sont jetés dès la navigation vers la validation.

## Formats

| Format | Traitement |
| --- | --- |
| Image | OCR natif (dev build) ou fallback démo (web) |
| Excel | Première feuille ; en-têtes FR/EN ou heuristique ligne à ligne |
| PDF | Couche texte via PDF.js ; scans image-only → message d’erreur |

## Règle métier

- Relevé ameli / mutuelle = **annoncé**
- Virement bancaire = **confirmé**
- Reste à charge = payé − CPAM confirmée − mutuelle confirmée

## Lots

Une capture, une feuille Excel ou un PDF peut contenir plusieurs lignes. Les lignes non rattachées restent dans une file "à classer".
