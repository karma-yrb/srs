/**
 * Un montant extrait est présent dès qu’il est renseigné et non nul.
 * Les retenues CPAM sont négatives : elles ne sont pas un « montant manquant ».
 */
export function isMissingExtractedAmount(
  amountCents: number | undefined | null,
): boolean {
  return amountCents == null || amountCents === 0;
}
