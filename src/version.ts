/**
 * Source runtime de la version produit.
 * Garder aligné avec package.json / app.json (`npm run bump`).
 * Les notes viennent de CHANGELOG.md → src/release-notes.json (généré).
 */
import releaseNotesJson from './release-notes.json';

export const APP_VERSION = '0.45.0';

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

/** Notes affichées dans l’app (historique complet du CHANGELOG, paginé côté UI). */
export const RELEASE_NOTES = releaseNotesJson as ReleaseNote[];

/** Taille de page de l’écran Notes de version. */
export const RELEASE_NOTES_PAGE_SIZE = 25;
