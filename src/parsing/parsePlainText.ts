import {
  isCpamTiersPayantLine,
  stripCpamTiersPayantLines,
} from '@/domain/cpam/cpamTiersPayant';
import {
  extractAmountCents,
  extractDate,
  extractNatureCode,
  extractReference,
} from '@/parsing/extractFields';
import type { CpamPersistedLineFields, ProofType } from '@/types/preuve';

export type ParsedOcrFields = {
  date?: string;
  amountCents?: number;
  label?: string;
  reference?: string;
  /** Code nature CPAM (PH7, CS…) — classification, pas clé de matching. */
  natureCode?: string;
  confidence: number;
} & CpamPersistedLineFields;

function defaultLabel(proofType: ProofType, text: string): string {
  const firstLine =
    text
      .split(/\n+/)
      .map((line) => line.trim())
      .find((line) => line.length > 2) ?? '';

  if (firstLine.length >= 4 && firstLine.length <= 80) {
    return firstLine;
  }

  switch (proofType) {
    case 'paiement_soin':
      return 'Paiement de soin';
    case 'releve_cpam':
      return 'Remboursement CPAM';
    case 'releve_mutuelle':
      return 'Remboursement mutuelle';
    case 'virement_banque':
      return 'Virement bancaire';
  }
}

/**
 * Heuristique MVP : transforme un texte brut (OCR, Excel, PDF) en champs éditables.
 * La validation humaine reste obligatoire avant enregistrement.
 * Les lignes « réglé le … au destinataire … » (tiers payant) sont ignorées.
 */
export function parseOcrText(
  rawLines: string[],
  proofType: ProofType,
): ParsedOcrFields {
  const filteredLines = rawLines.filter(
    (line) => line.trim().length > 0 && !isCpamTiersPayantLine(line),
  );
  const text = stripCpamTiersPayantLines(filteredLines.join('\n'));
  if (!text) {
    // Bloc uniquement tiers payant → aucune entrée (pas de date / montant / label).
    return { confidence: 0 };
  }

  const date = extractDate(text);
  const amountCents = extractAmountCents(text);
  const reference = extractReference(text);
  const natureCode = extractNatureCode(text);
  const label = defaultLabel(proofType, text);

  let confidence = 0.35;
  if (date) confidence += 0.2;
  if (amountCents != null) confidence += 0.25;
  if (reference) confidence += 0.1;
  if (natureCode) confidence += 0.05;
  if (text.length > 20) confidence += 0.05;

  return {
    date,
    amountCents,
    label,
    reference,
    natureCode,
    confidence: Math.min(0.95, confidence),
  };
}

/** Texte de démo quand le module natif OCR n'est pas disponible (web / Expo Go). */
export function fallbackDemoText(proofType: ProofType): string[] {
  switch (proofType) {
    case 'paiement_soin':
      return [
        'Consultation généraliste',
        'Bénéficiaire Camille Dupont',
        'Dr Moreau',
        'Payé le 02/12/2026',
        'Montant 30,00 €',
        'Carte bancaire',
      ];
    case 'releve_cpam':
      return [
        'période du 01/01/2026 au 31/01/2026',
        'dates nature des prestations montant payé base du rembours. taux montant versé',
        'maladie',
        'réf 0010 2536410005252',
        '27/12/2025 PHARMACIE (PH7) 1,11 1,11 65 % 0,72',
        'franchise à retenir (FRT) -1,00',
        '27/12/2025 HONOR. DISPENS. (HD7) 1,02 1,02 65 % 0,66',
        '27/12/2025 HONOR.DISPENS.REM (HDR) 0,61 0,61 65 % 0,40',
        'réglé le 02/01/2026 au destinataire PHARMACIE EXEMPLE : 1,78 euro(s)',
        'réf 0010 2601150099999',
        '15/01/2026 GENERALISTE (G) 30,00 25,00 70 % 16,50',
        'participation forfaitaire (PFH) -1,00',
        'réf 0010 2601180088888',
        '18/01/2026 CONSULTATION (CS) 50,00 30,00 70 % 20,00',
        'réf 0010 2601210023102',
        '07/01/2026 PHARMACIE (PH7) 28,65 28,65 65 % 18,62',
        'franchise à retenir (FRT) -1,00',
        '07/01/2026 HONOR. DISPENS. (HD7) 1,02 1,02 65 % 0,66',
        '07/01/2026 HONOR.DISPENS.REM (HDR) 0,61 0,61 65 % 0,40',
        'réf 0010 2601210023103',
        '07/01/2026 PHARMACIE (PH7) 4,53 4,53 65 % 2,94',
        'franchise à retenir (FRT) -1,00',
        '07/01/2026 HONOR. DISPENS. (HD7) 1,02 1,02 65 % 0,66',
        '07/01/2026 HONOR.DISPENS.REM (HDR) 0,61 0,61 65 % 0,40',
        'réglé le 13/01/2026 au destinataire PHARMACIE EXEMPLE : 23,68 euro(s)',
      ];
    case 'releve_mutuelle':
      return [
        'Mutuelle exemple',
        'Remboursement complémentaire',
        'Bénéficiaire Camille Dupont',
        'Date 07/12/2026',
        'Montant 11,30 €',
        'Réf MUT-7781',
      ];
    case 'virement_banque':
      return [
        '05/11  VIREMENT DE CPAM 77                                                    9,00',
        '       263080008402 263080008402 REFERENCE : 0189309600000400',
        '17/11  VIREMENT DE CPAM 77                                                   27,00',
        '       263200003406 263200003406 REFERENCE : 0189321600000400',
        '18/11  VIREMENT INSTANTANE A                                                 61,00',
        '       ASSURE ALPHA Remboursements CPAM',
      ];
  }
}
