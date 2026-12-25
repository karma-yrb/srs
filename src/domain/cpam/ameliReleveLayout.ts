/**
 * Mise en page relevé ameli multi-pages :
 * - ne garder que le corps sous « Voici le détail des versements… » (chaque page) ;
 * - ignorer en-têtes / pieds (page, logo, assuré, NIR, démarches, adresses) ;
 * - conserver un flux continu pour qu’un acte page N + « réglé le » page N+1
 *   reste le même bloc logique.
 */

import { extractCpamPourPrenom } from '@/domain/beneficiaire/beneficiary';
import { isCpamTiersPayantLine } from '@/domain/cpam/cpamTiersPayant';

const DETAIL_VERSEMENTS_RE =
  /voici\s+le\s+d[eé]tail\s+des\s+versements[^\n]*/i;

const REF_RE = /\br[eé]f\s+(\d{4})\s+(\d{10,})\b/i;
const DATE_FR_RE = /\b(\d{2})\/(\d{2})\/(\d{4})\b/;
const COLUMN_HEADER_RE =
  /nature\s+des\s+prestations|montant\s+vers[eé]|montant\s+pay[eé]|base\s+du\s+rembours/i;
const REGIME_RE = /^\s*(maladie|maternité|maternite|accident|invalidit)/i;

/**
 * Ligne d’en-tête / pied de page ameli (hors tableau d’actes).
 * Ne matche pas `pour PRÉNOM né(e) le`, `réf`, actes, ni `réglé le`.
 */
export function isAmeliPageChromeLine(line: string): boolean {
  const t = line.replace(/[\u00a0\u202f]/g, ' ').trim();
  if (!t) {
    return true;
  }
  // Contenu métier — ne jamais traiter comme chrome.
  if (extractCpamPourPrenom(t)) {
    return false;
  }
  if (REF_RE.test(t)) {
    return false;
  }
  if (isCpamTiersPayantLine(t)) {
    return false;
  }
  if (REGIME_RE.test(t)) {
    return false;
  }
  if (/franchise|participation\s+forfaitaire/i.test(t)) {
    return false;
  }
  if (DATE_FR_RE.test(t) && /\([A-Z0-9+]/i.test(t)) {
    return false;
  }
  // Totaux de virement assuré (« le 04/11/2026 : 9,00 euro(s) ») — pas chrome,
  // mais pas un acte : le parseur les ignore séparément.
  if (/^le\s+\d{2}\/\d{2}\/\d{4}\s*:/i.test(t)) {
    return false;
  }

  if (/^page\s*\d+/i.test(t) || /\bn[°o]?\s*page\b/i.test(t)) {
    return true;
  }
  if (/^\d{1,3}\s*\/\s*\d{1,3}$/.test(t)) {
    return true;
  }
  if (
    /\bnir\b|\bn[°o]\s*(?:d['’]?\s*)?inscription|\bn[°o]\s*(?:de\s+)?s[eé]curit|assur[eé]\s+social/i.test(
      t,
    )
  ) {
    return true;
  }
  if (/pour\s+toutes?\s+vos\s+d[eé]marches|pour\s+toute\s+d[eé]marche/i.test(t)) {
    return true;
  }
  if (/ameli\.fr|www\.ameli|application\s+ameli/i.test(t)) {
    return true;
  }
  if (/caisse\s+d['’]?assurance\s+maladie|assurance\s+maladie/i.test(t)) {
    return true;
  }
  if (/voici\s+le\s+d[eé]tail\s+des\s+versements/i.test(t)) {
    return true;
  }
  if (/le\s+remboursement\s+des\s+sommes|organisme\s+compl[eé]mentaire/i.test(t)) {
    return true;
  }
  if (/ces\s+informations\s+ont\s+[eé]t[eé]\s+directement\s+transmises/i.test(t)) {
    return true;
  }
  if (/relev[eé]\s+de\s+prestations/i.test(t)) {
    return true;
  }
  if (/p[eé]riode\s+du\b/i.test(t)) {
    return true;
  }
  if (COLUMN_HEADER_RE.test(t)) {
    return true;
  }
  if (
    /^(?:m\.|mme|mlle|monsieur|madame)(?:\s|$)/i.test(t) &&
    !/\([A-Z0-9+]{1,6}\)/i.test(t)
  ) {
    return true;
  }
  if (/^\d{5}\s+[A-ZÀ-Ü]/i.test(t)) {
    return true;
  }
  if (
    /^\d{1,4}\s+.*\b(?:rue|av\.?|avenue|bd\.?|boulevard|chemin|impasse|place|all[eé]e)\b/i.test(
      t,
    )
  ) {
    return true;
  }
  if (/^(?:tel|t[eé]l\.?|fax)\b/i.test(t)) {
    return true;
  }
  if (/document\s+pour\s+information|t[eé]l[eé]transmis/i.test(t)) {
    return true;
  }
  if (/^cs\s+\d{5}\b/i.test(t)) {
    return true;
  }
  return false;
}

function stripPageEdges(page: string): string {
  const lines = page
    .split(/\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  let start = 0;
  while (start < lines.length && isAmeliPageChromeLine(lines[start])) {
    start += 1;
  }
  let end = lines.length;
  while (end > start && isAmeliPageChromeLine(lines[end - 1])) {
    end -= 1;
  }
  return lines.slice(start, end).join('\n');
}

/**
 * Prépare un relevé ameli (éventuellement multi-pages séparées par `\f`) :
 * corps sous « Voici le détail des versements… » (re-coupé par page),
 * chrome retiré, flux continu.
 */
export function prepareAmeliReleveText(text: string): string {
  const raw = text.replace(/\r\n/g, '\n');
  if (!raw.trim()) {
    return '';
  }

  const pages = raw.split(/\f+/);
  return pages
    .map((page) => {
      let body = page;
      const detail = DETAIL_VERSEMENTS_RE.exec(body);
      if (detail) {
        body = body.slice(detail.index + detail[0].length);
      }
      return stripPageEdges(body);
    })
    .filter((page) => page.length > 0)
    .join('\n')
    .trim();
}
