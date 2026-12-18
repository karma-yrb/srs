import type { CareImportCategory } from '@/domain/careCategory';
import { filterRowsByCareCategory } from '@/domain/careCategory';
import { isCpamTiersPayantLine } from '@/domain/cpamTiersPayant';
import type { LineExtractionSource, ProofType } from '@/types/preuve';
import {
  cpamRowsToOcrFields,
  looksLikeCpamReleve,
  parseCpamReleveText,
  type ParseCpamReleveOptions,
} from '@/ocr/parseCpamReleve';
import {
  banqueCreditRawSummary,
  fallbackBanqueDemoText,
  looksLikeBanqueReleve,
  parseBanqueReleveText,
} from '@/ocr/parseBanqueReleve';
import {
  fallbackDemoText,
  parseOcrText,
  type ParsedOcrFields,
} from '@/ocr/parseOcrText';
import { centsToPlainEuro } from '@/utils/money';

export type OcrRunResult = ParsedOcrFields & {
  /** Texte brut temporaire — purgé à la validation. */
  rawText: string;
  ocrSource: Exclude<LineExtractionSource, 'excel' | 'pdf'>;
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
): OcrRunResult[] {
  const fullText = rawLines.join('\n');

  if (proofType === 'virement_banque' && looksLikeBanqueReleve(fullText)) {
    const bankRows = parseBanqueReleveText(fullText);
    return bankRows.map((parsed) => ({
      date: parsed.date,
      amountCents: parsed.amountCents,
      label: parsed.label,
      confidence: parsed.confidence,
      rawText: banqueCreditRawSummary(parsed),
      ocrSource,
    }));
  }

  if (
    proofType === 'releve_cpam' &&
    looksLikeCpamReleve(fullText)
  ) {
    const cpamRows = parseCpamReleveText(fullText, careCategory, options);
    if (cpamRows.length > 0) {
      return cpamRowsToOcrFields(cpamRows).map((parsed) => {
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
      });
    }
    // Parseur CPAM OK mais filtre catégorie vide → ne pas retomber sur le générique.
    if (looksLikeCpamReleve(fullText) && careCategory) {
      return [];
    }
  }

  // Fallback générique : ignorer un OCR réduit à une ligne « réglé le … ».
  if (rawLines.every((line) => !line.trim() || isCpamTiersPayantLine(line))) {
    return [];
  }

  const parsed = parseOcrText(rawLines, proofType);
  if (parsed.confidence === 0 && parsed.date == null && parsed.amountCents == null) {
    return [];
  }
  const row = {
    ...parsed,
    rawText: fullText,
    ocrSource,
  };
  if (!careCategory || proofType === 'virement_banque') {
    return [row];
  }
  return filterRowsByCareCategory([row], careCategory);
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
): Promise<OcrRunResult[]> {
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
): Promise<OcrRunResult[]> {
  const results: OcrRunResult[] = [];
  for (const uri of imageUris) {
    results.push(
      ...(await runOcrOnImage(uri, proofType, careCategory, options)),
    );
  }
  return results;
}
