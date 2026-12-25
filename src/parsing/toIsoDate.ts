/** Date calendaire JJ/MM/AAAA → AAAA-MM-JJ, sans contrôle de jour réel. */
export function toIsoDate(
  day: string,
  month: string,
  year: string,
): string | undefined {
  const y = Number(year);
  const m = Number(month);
  const d = Number(day);
  if (m < 1 || m > 12 || d < 1 || d > 31 || y < 2000) {
    return undefined;
  }
  return `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
}
