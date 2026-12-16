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
