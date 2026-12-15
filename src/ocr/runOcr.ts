import type { LineExtractionSource, ProofType } from '@/types/preuve';
import {
  fallbackDemoText,
  parseOcrText,
  type ParsedOcrFields,
} from '@/ocr/parseOcrText';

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

/**
 * OCR pragmatique MVP :
 * - `expo-text-extractor` (ML Kit Android / Vision iOS) sur build natif ;
 * - fallback démo + parsing heuristique si non supporté (web / Expo Go).
 *
 * Choix documenté dans le README : lib Expo native légère, hors cloud,
 * compatible SDK 52+, sans clé API.
 */
export async function runOcrOnImage(
  imageUri: string,
  proofType: ProofType,
): Promise<OcrRunResult> {
  const nativeLines = await tryNativeExtract(imageUri);
  const ocrSource = nativeLines ? 'native' : 'fallback';
  const rawLines = nativeLines ?? fallbackDemoText(proofType);
  const parsed = parseOcrText(rawLines, proofType);

  return {
    ...parsed,
    rawText: rawLines.join('\n'),
    ocrSource,
  };
}

export async function runOcrOnImages(
  imageUris: string[],
  proofType: ProofType,
): Promise<OcrRunResult[]> {
  const results: OcrRunResult[] = [];
  for (const uri of imageUris) {
    results.push(await runOcrOnImage(uri, proofType));
  }
  return results;
}
