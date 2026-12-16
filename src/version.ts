/**
 * Source runtime de la version produit.
 * Garder aligné avec package.json / app.json (`npm run bump`).
 * Les notes viennent de CHANGELOG.md → src/release-notes.json (généré).
 */
import releaseNotesJson from './release-notes.json';

export const APP_VERSION = '0.18.1';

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

/** Notes affichées dans l’app (N dernières versions du CHANGELOG). */
export const RELEASE_NOTES = releaseNotesJson as ReleaseNote[];
