/** Convertit une saisie euro (« 16,70 », « 16.70 € ») en centimes. */
export function euroInputToCents(value: string): number | undefined {
  const normalized = value
    .replace(/\u00a0/g, '')
    .replace(/\s/g, '')
    .replace(/€/g, '')
    .replace(/EUR/gi, '')
    .replace(',', '.');
  if (!normalized) {
    return undefined;
  }
  const amount = Number(normalized);
  if (!Number.isFinite(amount)) {
    return undefined;
  }
  return Math.round(amount * 100);
}

export function centsToInput(cents: number | undefined): string {
  if (cents == null) {
    return '';
  }
  return (cents / 100).toFixed(2);
}

/** Affichage monnaie FR (ex. « 16,70 € »). */
export function centsToEuroLabel(cents: number): string {
  return new Intl.NumberFormat('fr-FR', {
    style: 'currency',
    currency: 'EUR',
  }).format(cents / 100);
}

/** Libellé compact pour rawText OCR (virgule FR, suffixe €). */
export function centsToPlainEuro(cents: number): string {
  return `${(cents / 100).toFixed(2).replace('.', ',')} €`;
}
