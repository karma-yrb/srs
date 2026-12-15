# Processus OCR + import Excel

Décision : **extraction dès le départ** (OCR image ou parse Excel), avec validation humaine.

## Flux utilisateur

1. Ajouter une preuve (paiement, relevé CPAM, relevé mutuelle, virement banque).
2. **Importer** une image, un lot d’images, et/ou un Excel (`.xlsx` / `.xls`) — même bouton.
3. Lancer l’extraction (OCR et/ou lecture tableur).
4. Valider / corriger les champs extraits (date, montant, intitulé).
5. Rattacher aux soins.
6. Mettre à jour la timeline :
   `paye → cpam_annonce → cpam_vire → mutuelle_annonce → mutuelle_vire → clos`

## Minimisation des données

- Pendant la validation : le texte source peut être affiché pour aider à corriger.
- **Après validation** : pas de `rawText`, pas d’URI / octets d’image ou d’Excel — uniquement date, montant, intitulé, type, lien soin (et référence opérationnelle si utile).
- Les aperçus locaux sur l’écran d’ajout sont jetés dès la navigation vers la validation.

## Règle métier

- Relevé ameli / mutuelle = **annoncé**
- Virement bancaire = **confirmé**
- Reste à charge = payé − CPAM confirmée − mutuelle confirmée

## Lots

Une capture ou une feuille Excel peut contenir plusieurs lignes. Les lignes non rattachées restent dans une file "à classer".
