# Processus OCR + captures

Décision : **OCR dès le départ**, avec validation humaine.

## Flux utilisateur

1. Ajouter une preuve (paiement, relevé CPAM, relevé mutuelle, virement banque).
2. Joindre une capture ou un lot.
3. Lancer l'OCR.
4. Valider / corriger les champs extraits.
5. Rattacher aux soins.
6. Mettre à jour la timeline :
   `paye → cpam_annonce → cpam_vire → mutuelle_annonce → mutuelle_vire → clos`

## Règle métier

- Relevé ameli / mutuelle = **annoncé**
- Virement bancaire = **confirmé**
- Reste à charge = payé − CPAM confirmée − mutuelle confirmée

## Lots

Une capture peut contenir plusieurs lignes. Les lignes non rattachées restent dans une file "à classer".
