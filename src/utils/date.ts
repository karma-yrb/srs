/**
 * Affiche une date stockée (ISO AAAA-MM-JJ ou déjà JJ/MM/AAAA) en JJ/MM/AAAA.
 * Renvoie le libellé de repli si la valeur est absente ou non reconnue.
 */
export function formatDisplayDate(
  value: string | undefined,
  fallback = 'Date ?',
): string {
  if (!value) {
    return fallback;
  }
  const trimmed = value.trim();
  const iso = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (iso) {
    return `${iso[3]}/${iso[2]}/${iso[1]}`;
  }
  const fr = trimmed.match(/^(\d{2})[/.-](\d{2})[/.-](\d{4})$/);
  if (fr) {
    return `${fr[1]}/${fr[2]}/${fr[3]}`;
  }
  return trimmed;
}

/**
 * JJ/MM, avec l’année seulement si elle diffère de celle de `referenceDate`
 * (un remboursement de janvier pour un soin de décembre reste lisible).
 */
export function formatDayMonth(
  value: string | undefined,
  referenceDate?: string,
): string {
  const full = formatDisplayDate(value, '');
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(full);
  if (!match) {
    return full || 'date ?';
  }
  const refYear = /^(\d{4})-/.exec(toStorageDate(referenceDate))?.[1];
  return refYear === match[3] ? `${match[1]}/${match[2]}` : full;
}

/** Libellé des champs date saisis dans l’UI. */
export const DATE_FIELD_LABEL = 'Date (JJ/MM/AAAA)';

/**
 * Valeur pour un champ de saisie : JJ/MM/AAAA, ou chaîne vide si absente.
 * Ne change pas une valeur non reconnue (la laisse telle quelle).
 */
export function toInputDate(value: string | undefined): string {
  if (!value?.trim()) {
    return '';
  }
  return formatDisplayDate(value, '');
}

/**
 * Canonique AAAA-MM-JJ pour stockage / comparaison.
 * Accepte ISO ou JJ/MM/AAAA (séparateurs / . -).
 * Renvoie la chaîne normalisée en minuscules si le format n’est pas reconnu.
 */
export function toStorageDate(value: string | undefined): string {
  if (!value) {
    return '';
  }
  const trimmed = value.trim();
  const iso = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (iso) {
    return `${iso[1]}-${iso[2]}-${iso[3]}`;
  }
  const fr = trimmed.match(/^(\d{2})[/.-](\d{2})[/.-](\d{4})$/);
  if (fr) {
    return `${fr[3]}-${fr[2]}-${fr[1]}`;
  }
  return trimmed.toLowerCase();
}

/** Fenêtre carte / dépense : le débit peut suivre le paiement de 5 jours calendaires. */
export const PAYMENT_BANK_LOOKBACK_DAYS = 5;

/** Fenêtre CPAM : le crédit peut suivre le versement Ameli de 10 jours calendaires. */
export const CPAM_CREDIT_WINDOW_DAYS = 10;

const MS_PER_DAY = 1000 * 60 * 60 * 24;

function utcDayMs(value: string): number | null {
  const stored = toStorageDate(value);
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(stored);
  if (!iso) {
    return null;
  }
  const year = Number(iso[1]);
  const month = Number(iso[2]);
  const day = Number(iso[3]);
  const ms = Date.UTC(year, month - 1, day);
  const check = new Date(ms);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return ms;
}

/** Date calendaire reconnue (ISO ou JJ/MM/AAAA), jour réel inclus. */
export function isValidCalendarDate(value: string | undefined): boolean {
  if (!value?.trim()) {
    return false;
  }
  return utcDayMs(value) != null;
}

/**
 * Écart absolu en jours calendaires entre deux dates.
 * `null` si l’une des valeurs est absente ou invalide.
 */
export function daysBetweenIso(
  a?: string | null,
  b?: string | null,
): number | null {
  const signed = signedCalendarDays(a, b);
  return signed == null ? null : Math.abs(signed);
}

/**
 * Jours calendaires de `earlier` vers `later` (later − earlier).
 * `null` si l’une des valeurs est absente ou invalide.
 */
export function signedCalendarDays(
  later?: string | null,
  earlier?: string | null,
): number | null {
  if (!later || !earlier) {
    return null;
  }
  const laterMs = utcDayMs(later);
  const earlierMs = utcDayMs(earlier);
  if (laterMs == null || earlierMs == null) {
    return null;
  }
  return (laterMs - earlierMs) / MS_PER_DAY;
}

/**
 * `later` tombe le jour de `earlier`, ou au plus `maxDays` jours calendaires après.
 * Une date absente ou invalide est hors fenêtre.
 */
export function isOnOrAfterWithinDays(
  later: string | undefined | null,
  earlier: string | undefined | null,
  maxDays: number,
): boolean {
  const gap = signedCalendarDays(later, earlier);
  return gap != null && gap >= 0 && gap <= maxDays;
}

/**
 * Fenêtre d’une suggestion ligne → soin, selon le sens de l’opération.
 * - paiement : le soin est le jour du paiement ou jusqu’à 5 jours avant ;
 * - CPAM : l’acte et le soin sont le même événement, écart au plus 10 jours ;
 * - virement : le crédit est le jour du soin ou jusqu’à 10 jours après ;
 * - mutuelle : pas de filtre dur ici.
 * Le choix manuel n’utilise pas ce filtre.
 */
export function careSuggestionDateAllowed(
  proofType: 'paiement_soin' | 'releve_cpam' | 'releve_mutuelle' | 'virement_banque',
  lineDate: string | undefined,
  careDate: string | undefined,
): boolean {
  if (proofType === 'paiement_soin') {
    return isOnOrAfterWithinDays(lineDate, careDate, PAYMENT_BANK_LOOKBACK_DAYS);
  }
  if (proofType === 'releve_cpam') {
    const gap = daysBetweenIso(lineDate, careDate);
    return gap != null && gap <= CPAM_CREDIT_WINDOW_DAYS;
  }
  if (proofType === 'virement_banque') {
    return isOnOrAfterWithinDays(lineDate, careDate, CPAM_CREDIT_WINDOW_DAYS);
  }
  return true;
}
