import type { CareImportCategory } from '@/domain/soin/careCategory';
import {
  careCategoryAppliesToProofType,
  filterRowsByCareCategory,
} from '@/domain/soin/careCategory';
import { isCpamTiersPayantLine } from '@/domain/cpam/cpamTiersPayant';
import type {
  BankPersistedLineFields,
  CpamPaymentTotal,
  CpamReferenceAct,
  LineExtractionSource,
  ProofType,
} from '@/types/preuve';
import {
  looksLikeCpamReleve,
  parseCpamReleveForImport,
  type ParseCpamReleveOptions,
} from '@/ocr/parseCpamReleve';
import {
  banqueCreditRawSummary,
  fallbackBanqueDemoText,
  looksLikeBanqueReleve,
  parseBanqueReleveDetailed,
} from '@/ocr/parseBanqueReleve';
import {
  fallbackDemoText,
  parseOcrText,
  type ParsedOcrFields,
} from '@/parsing/parsePlainText';
import { centsToPlainEuro } from '@/utils/money';

export type OcrRunResult = ParsedOcrFields &
  BankPersistedLineFields & {
    /** Texte brut temporaire — purgé à la validation. */
    rawText: string;
    ocrSource: Exclude<LineExtractionSource, 'excel' | 'pdf'>;
  };

export type OcrParseResult = {
  rows: OcrRunResult[];
  paymentTotals: CpamPaymentTotal[];
  referenceActs?: CpamReferenceAct[];
  /** Lignes exclues. */
  excludedCount?: number;
  /** Texte OCR source, pour recoller plusieurs pages / photos. */
  fullText?: string;
  incompleteNotice?: string;
  sourceTexts?: string[];
};

async function tryNativeExtract(imageUri: string): Promise<string[] | null> {
  try {
    const module = await import('expo-text-extractor');
    if (!module.isSupported) {
      return null;
    }
    const lines = await module.extractTextFromImage(imageUri);
    if (!lines || lines.length === 0) {
      return null;
    }
    return lines;
  } catch {
    // Module natif absent (web, Expo Go sans build) → fallback contrôlé.
    return null;
  }
}

function parseImageLines(
  rawLines: string[],
  proofType: ProofType,
  ocrSource: Exclude<LineExtractionSource, 'excel' | 'pdf'>,
  careCategory?: CareImportCategory,
  options?: ParseCpamReleveOptions,
): OcrParseResult {
  const fullText = rawLines.join('\n');

  if (proofType === 'virement_banque' && looksLikeBanqueReleve(fullText)) {
    const banque = parseBanqueReleveDetailed(fullText);
    return {
      paymentTotals: [],
      excludedCount: banque.excludedCount,
      rows: banque.rows.map((parsed) => ({
        date: parsed.date,
        amountCents: parsed.amountCents,
        label: parsed.label,
        confidence: parsed.confidence,
        rawText: banqueCreditRawSummary(parsed),
        ocrSource,
        bankSource: 'cpam' as const,
        bankClassification: 'libelle' as const,
      })),
    };
  }

  if (
    proofType === 'releve_cpam' &&
    looksLikeCpamReleve(fullText)
  ) {
    const parsedReleve = parseCpamReleveForImport(fullText, options);
    if (
      parsedReleve.rows.length > 0 ||
      parsedReleve.referenceActs.length > 0 ||
      parsedReleve.excludedCount > 0
    ) {
      return {
        paymentTotals: parsedReleve.paymentTotals,
        referenceActs: parsedReleve.referenceActs,
        excludedCount: parsedReleve.excludedCount,
        fullText,
        ...(parsedReleve.incompleteNotice
          ? { incompleteNotice: parsedReleve.incompleteNotice }
          : {}),
        rows: parsedReleve.rows.map((parsed) => {
          const amountLabel =
            parsed.amountCents != null
              ? centsToPlainEuro(parsed.amountCents)
              : undefined;
          return {
            ...parsed,
            // Résumé d’acte uniquement — pas d’en-tête / PII du document.
            rawText: [
              parsed.date,
              parsed.label,
              amountLabel,
              parsed.reference,
              parsed.natureCode,
            ]
              .filter(Boolean)
              .join(' · '),
            ocrSource,
          };
        }),
      };
    }
  }

  // Fallback générique : ignorer un OCR réduit à une ligne « réglé le … ».
  if (rawLines.every((line) => !line.trim() || isCpamTiersPayantLine(line))) {
    return { rows: [], paymentTotals: [] };
  }

  const parsed = parseOcrText(rawLines, proofType);
  if (parsed.confidence === 0 && parsed.date == null && parsed.amountCents == null) {
    return { rows: [], paymentTotals: [], fullText };
  }
  const row = {
    ...parsed,
    rawText: fullText,
    ocrSource,
  };
  if (!careCategory || !careCategoryAppliesToProofType(proofType)) {
    return { rows: [row], paymentTotals: [] };
  }
  return {
    rows: filterRowsByCareCategory([row], careCategory),
    paymentTotals: [],
  };
}

/**
 * OCR pragmatique MVP :
 * - `expo-text-extractor` (ML Kit Android / Vision iOS) sur build natif ;
 * - fallback démo + parsing heuristique si non supporté (web / Expo Go).
 * - relevé CPAM : parseur tabulaire dédié → une entrée par acte (versé).
 *
 * Choix documenté dans le README : lib Expo native légère, hors cloud,
 * compatible SDK 52+, sans clé API.
 */
export async function runOcrOnImage(
  imageUri: string,
  proofType: ProofType,
  careCategory?: CareImportCategory,
  options?: ParseCpamReleveOptions,
): Promise<OcrParseResult> {
  const nativeLines = await tryNativeExtract(imageUri);
  const ocrSource = nativeLines ? 'native' : 'fallback';
  const rawLines =
    nativeLines ??
    (proofType === 'virement_banque'
      ? fallbackBanqueDemoText()
      : fallbackDemoText(proofType));
  return parseImageLines(rawLines, proofType, ocrSource, careCategory, options);
}

export async function runOcrOnImages(
  imageUris: string[],
  proofType: ProofType,
  careCategory?: CareImportCategory,
  options?: ParseCpamReleveOptions,
): Promise<OcrParseResult> {
  const rows: OcrRunResult[] = [];
  const paymentTotals: CpamPaymentTotal[] = [];
  const referenceActs: CpamReferenceAct[] = [];
  const sourceTexts: string[] = [];
  let excludedCount = 0;
  for (const uri of imageUris) {
    const parsed = await runOcrOnImage(
      uri,
      proofType,
      careCategory,
      options,
    );
    rows.push(...parsed.rows);
    paymentTotals.push(...parsed.paymentTotals);
    referenceActs.push(...(parsed.referenceActs ?? []));
    excludedCount += parsed.excludedCount ?? 0;
    if (parsed.fullText) {
      sourceTexts.push(parsed.fullText);
    }
  }
  return { rows, paymentTotals, referenceActs, excludedCount, sourceTexts };
}
