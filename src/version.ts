/**
 * Source runtime de la version produit.
 * Garder aligné avec package.json / app.json (`npm run bump`).
 * Les notes viennent de CHANGELOG.md → src/release-notes.json (généré)
 * et ne sont chargées que sur l’écran Notes.
 */

export const APP_VERSION = '0.51.4';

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

/** Taille de page de l’écran Notes de version. */
export const RELEASE_NOTES_PAGE_SIZE = 25;

/** Charge l’historique complet, uniquement à l’ouverture de `/notes`. */
export async function loadReleaseNotes(): Promise<ReleaseNote[]> {
  const notes = await import('./release-notes.json');
  return notes.default as ReleaseNote[];
}
