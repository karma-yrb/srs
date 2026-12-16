/**
 * Source runtime de la version produit.
 * Garder aligné avec package.json, app.json et CHANGELOG.md
 * (utiliser `npm run bump`).
 */
export const APP_VERSION = '0.17.0';

export type ReleaseSection = {
  heading: string;
  items: string[];
};

export type ReleaseNote = {
  version: string;
  date: string;
  summary: string;
  sections: ReleaseSection[];
};

/** Notes affichées dans l’app (miroir lisible de CHANGELOG.md). */
export const RELEASE_NOTES: ReleaseNote[] = [
  {
    version: '0.17.0',
    date: '2026-12-16',
    summary:
      "compteurs de liste et suppression multi-sélection.",
    sections: [
      {
        heading: "UI",
        items: [
          "compteurs de liste et suppression multi-sélection",
        ],
      },
    ],
  },
  {
    version: '0.16.0',
    date: '2026-12-16',
    summary:
      "Fonctionnalités : garde updated_at avant push et signal conflit visible · extraire proofSideEffects pur et useSnapshotSync · déplacer codes nature / tiers payant / catégorie vers domain.",
    sections: [
      {
        heading: "Fonctionnalités",
        items: [
          "sync: garde updated_at avant push et signal conflit visible",
        ],
      },
      {
        heading: "Refactoring",
        items: [
          "state: extraire proofSideEffects pur et useSnapshotSync",
          "domain: déplacer codes nature / tiers payant / catégorie vers domain",
        ],
      },
    ],
  },
  {
    version: '0.15.1',
    date: '2026-12-16',
    summary:
      "Corrige les soins « Payé » sans montant : report depuis la preuve paiement, statut Payé interdit sans montant, réparation soft au chargement.",
    sections: [
      {
        heading: "Correctifs",
        items: [
          "Ne plus marquer un soin « Payé » si le montant payé est manquant ou ≤ 0",
          "Reporter amountPaidCents depuis paiement_soin (ligne + sœurs de réf)",
          "Propager montant/statut aussi à l’édition manuelle d’une preuve liée",
          "Réparer soft au load : relink orphelin unique date+libellé + backfill",
        ],
      },
    ],
  },
  {
    version: '0.15.0',
    date: '2026-12-16',
    summary:
      "section Validation OCR repliable avec état mémorisé.",
    sections: [
      {
        heading: "Fonctionnalités",
        items: [
          "preuves: section Validation OCR repliable avec état mémorisé",
        ],
      },
    ],
  },
  {
    version: '0.14.0',
    date: '2026-12-16',
    summary:
      "sections File à classer et Preuves enregistrées repliables.",
    sections: [
      {
        heading: "Fonctionnalités",
        items: [
          "preuves: sections File à classer et Preuves enregistrées repliables",
        ],
      },
    ],
  },
  {
    version: '0.13.4',
    date: '2026-12-16',
    summary:
      "propager le montant payé du paiement_soin et détail Synthèse.",
    sections: [
      {
        heading: "Correctifs",
        items: [
          "soins: propager le montant payé du paiement_soin et détail Synthèse",
        ],
      },
    ],
  },
  {
    version: '0.13.3',
    date: '2026-12-16',
    summary:
      "réutiliser careAmountDisplay sur Synthèse, Soins et listes d’édition.",
    sections: [
      {
        heading: "UI",
        items: [
          "réutiliser careAmountDisplay sur Synthèse, Soins et listes d’édition",
        ],
      },
    ],
  },
  {
    version: '0.13.2',
    date: '2026-12-16',
    summary:
      "clarifier montants 0 € et resserrer suggestions paiement→soin.",
    sections: [
      {
        heading: "Correctifs",
        items: [
          "preuves: clarifier montants 0 € et resserrer suggestions paiement→soin",
        ],
      },
    ],
  },
  {
    version: '0.13.1',
    date: '2026-12-16',
    summary:
      "masquer la bannière lot si plus aucune ligne à valider.",
    sections: [
      {
        heading: "UI",
        items: [
          "masquer la bannière lot si plus aucune ligne à valider",
        ],
      },
    ],
  },
  {
    version: '0.13.0',
    date: '2026-12-16',
    summary:
      "lier tickets/honoraires aux groupes réf avec score flou et lot.",
    sections: [
      {
        heading: "Fonctionnalités",
        items: [
          "cpam: lier tickets/honoraires aux groupes réf avec score flou et lot",
        ],
      },
    ],
  },
  {
    version: '0.12.1',
    date: '2026-12-16',
    summary:
      "inclure la réf dans la clé de doublon.",
    sections: [
      {
        heading: "Correctifs",
        items: [
          "cpam: inclure la réf dans la clé de doublon",
        ],
      },
    ],
  },
  {
    version: '0.12.0',
    date: '2026-12-16',
    summary:
      "Fonctionnalités : persister réf et code nature pour distinguer opérations et médecins · redeploy Pages après correction des secrets Supabase.",
    sections: [
      {
        heading: "Fonctionnalités",
        items: [
          "cpam: persister réf et code nature pour distinguer opérations et médecins",
        ],
      },
    ],
  },
  {
    version: '0.11.1',
    date: '2026-12-16',
    summary:
      "Correctifs : fiabiliser EXPO_PUBLIC_* pour le build Pages · injecter les secrets Supabase dans le build Pages d’auto-release.",
    sections: [
      {
        heading: "Correctifs",
        items: [
          "sync: fiabiliser EXPO_PUBLIC_* pour le build Pages",
        ],
      },
    ],
  },
  {
    version: '0.11.0',
    date: '2026-12-15',
    summary:
      "persister ProofStore et sync Supabase snapshot.",
    sections: [
      {
        heading: "Fonctionnalités",
        items: [
          "sync: persister ProofStore et sync Supabase snapshot",
        ],
      },
    ],
  },
  {
    version: '0.10.1',
    date: '2026-12-15',
    summary:
      "afficher toutes les dates en JJ/MM/AAAA.",
    sections: [
      {
        heading: "UI",
        items: [
          "afficher toutes les dates en JJ/MM/AAAA",
        ],
      },
    ],
  },
  {
    version: '0.10.0',
    date: '2026-12-15',
    summary:
      "action Écarter pour retirer une ligne du lot sans l'enregistrer.",
    sections: [
      {
        heading: "Fonctionnalités",
        items: [
          "preuves: action Écarter pour retirer une ligne du lot sans l'enregistrer",
        ],
      },
    ],
  },
  {
    version: '0.9.2',
    date: '2026-12-15',
    summary:
      "enchaîner validation et liaison sur chaque ligne du lot.",
    sections: [
      {
        heading: "Correctifs",
        items: [
          "preuves: enchaîner validation et liaison sur chaque ligne du lot",
        ],
      },
    ],
  },
  {
    version: '0.9.1',
    date: '2026-12-15',
    summary:
      "import multi-PDF partiel sans bloquer le lot.",
    sections: [
      {
        heading: "Correctifs",
        items: [
          "preuves: import multi-PDF partiel sans bloquer le lot",
        ],
      },
    ],
  },
  {
    version: '0.9.0',
    date: '2026-12-15',
    summary:
      "détecter les doublons à l'import et à la validation.",
    sections: [
      {
        heading: "Fonctionnalités",
        items: [
          "preuves: détecter les doublons à l'import et à la validation",
        ],
      },
    ],
  },
  {
    version: '0.8.1',
    date: '2026-12-15',
    summary:
      "afficher clairement la date sur Preuves.",
    sections: [
      {
        heading: "UI",
        items: [
          "afficher clairement la date sur Preuves",
        ],
      },
    ],
  },
  {
    version: '0.8.0',
    date: '2026-12-15',
    summary:
      "interrupteur Consultation/Pharmacie avant import.",
    sections: [
      {
        heading: "Fonctionnalités",
        items: [
          "preuves: interrupteur Consultation/Pharmacie avant import",
        ],
      },
    ],
  },
  {
    version: '0.7.1',
    date: '2026-12-15',
    summary:
      "ignorer les lignes CPAM réglé au destinataire (tiers payant).",
    sections: [
      {
        heading: "Correctifs",
        items: [
          "ocr: ignorer les lignes CPAM réglé au destinataire (tiers payant)",
        ],
      },
    ],
  },
  {
    version: '0.7.0',
    date: '2026-12-15',
    summary:
      "parseur relevé CPAM et boutons de validation clarifiés.",
    sections: [
      {
        heading: "Fonctionnalités",
        items: [
          "ocr: parseur relevé CPAM et boutons de validation clarifiés",
        ],
      },
    ],
  },
  {
    version: '0.6.2',
    date: '2026-12-15',
    summary:
      "retirer l'avertissement OCR démo web.",
    sections: [
      {
        heading: "UI",
        items: [
          "retirer l'avertissement OCR démo web",
        ],
      },
    ],
  },
  {
    version: '0.6.1',
    date: '2026-12-15',
    summary:
      "servir le worker PDF depuis la base /srs/.",
    sections: [
      {
        heading: "Correctifs",
        items: [
          "preuves: servir le worker PDF depuis la base /srs/",
        ],
      },
    ],
  },
  {
    version: '0.6.0',
    date: '2026-12-15',
    summary:
      "profils actifs et filtre d'import.",
    sections: [
      {
        heading: "Fonctionnalités",
        items: [
          "beneficiaires: profils actifs et filtre d'import",
        ],
      },
    ],
  },
  {
    version: '0.5.0',
    date: '2026-12-15',
    summary:
      "remplacer les confirmations système par des modals internes.",
    sections: [
      {
        heading: "UI",
        items: [
          "remplacer les confirmations système par des modals internes",
        ],
      },
    ],
  },
  {
    version: '0.4.0',
    date: '2026-12-15',
    summary:
      "importer PDF et multi-fichiers.",
    sections: [
      {
        heading: "Fonctionnalités",
        items: [
          "preuves: importer PDF et multi-fichiers",
        ],
      },
    ],
  },
  {
    version: '0.3.0',
    date: '2026-12-15',
    summary:
      "minimiser les données et importer Excel.",
    sections: [
      {
        heading: "Fonctionnalités",
        items: [
          "preuves: minimiser les données et importer Excel",
        ],
      },
    ],
  },
  {
    version: '0.2.0',
    date: '2026-12-15',
    summary:
      "automatiser le bump semver depuis les Conventional Commits.",
    sections: [
      {
        heading: "Fonctionnalités",
        items: [
          "versioning: automatiser le bump semver depuis les Conventional Commits",
        ],
      },
    ],
  },
  {
    version: '0.1.1',
    date: '2026-12-15',
    summary:
      "Polish UI des actions Modifier/Supprimer sur les listes.",
    sections: [
      {
        heading: "UI",
        items: [
          "Bouton Modifier en orange (plus de vert, réservé à la validation).",
          "Actions Modifier/Supprimer collées sur la ligne meta/source (pas de ligne dédiée).",
          "Titres de cartes lisibles jusqu’à 2 lignes ; meta tronquée si besoin pour garder les pastilles sur une seule ligne mobile.",
          "Appliqué aux listes Soins, Preuves, Remboursements et Virements.",
        ],
      },
    ],
  },
  {
    version: '0.1.0',
    date: '2026-12-15',
    summary:
      'Première version produit : web / PWA, OCR des preuves, édition / suppression, déploiement GitHub Pages.',
    sections: [
      {
        heading: 'Web / PWA',
        items: [
          'Priorité Expo web avec layout responsive (nav latérale desktop, onglets mobile).',
          'Manifeste PWA, icônes et service worker léger pour installabilité.',
          'Export statique web (`npm run build:web`).',
        ],
      },
      {
        heading: 'OCR des preuves',
        items: [
          'Flux ajouter → OCR → validation humaine → rattachement à un soin.',
          'Parsing heuristique local des captures (CPAM, mutuelle, banque, paiement).',
          'Fallback démo clair lorsque le module OCR natif est indisponible (navigateur).',
        ],
      },
      {
        heading: 'Modifier / supprimer',
        items: [
          'Édition et suppression des preuves, soins, remboursements et virements.',
          'Actions compactes sur une ligne, confirmation avant suppression.',
          'Cascade des liens (ex. suppression d’un soin sans orphelins cassés).',
        ],
      },
      {
        heading: 'GitHub Pages',
        items: [
          'Déploiement automatique sur push `main` via Actions.',
          'App live : https://karma-yrb.github.io/srs/',
        ],
      },
      {
        heading: 'Versioning',
        items: [
          'Numéro de version affiché à côté de SRS, cliquable vers ces notes.',
          'CHANGELOG semver + script `npm run bump`.',
        ],
      },
    ],
  },
];
