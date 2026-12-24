import {
  careCategoryAppliesToProofType,
  filterRowsByCareCategory,
  type CareImportCategory,
} from '@/domain/careCategory';
import {
  isCpamTiersPayantLine,
  stripCpamTiersPayantLines,
} from '@/domain/cpamTiersPayant';
import {
  looksLikeCpamReleve,
  parseCpamReleveForImport,
  type ParseCpamReleveOptions,
} from '@/ocr/parseCpamReleve';
import {
  banqueCreditRawSummary,
  looksLikeBanqueReleve,
  parseBanqueReleveDetailed,
} from '@/ocr/parseBanqueReleve';
import {
  extractAmountCents,
  extractDate,
  parseOcrText,
} from '@/ocr/parseOcrText';
import type {
  BankPersistedLineFields,
  CpamPaymentTotal,
  CpamPersistedLineFields,
  CpamReferenceAct,
  LineExtractionSource,
  ProofType,
} from '@/types/preuve';

export type PdfParsedRow = {
  date?: string;
  amountCents?: number;
  label?: string;
  reference?: string;
  natureCode?: string;
  confidence: number;
  rawText: string;
  ocrSource: LineExtractionSource;
} & CpamPersistedLineFields &
  BankPersistedLineFields;

export type PdfParseResult = {
  rows: PdfParsedRow[];
  paymentTotals: CpamPaymentTotal[];
  referenceActs?: CpamReferenceAct[];
  /** Lignes Macif écartées. */
  excludedCount?: number;
};

type PdfjsTextItem = {
  str?: string;
  hasEOL?: boolean;
};

type PdfjsModule = {
  version: string;
  GlobalWorkerOptions: { workerSrc: string };
  getDocument: (params: {
    data: ArrayBuffer | Uint8Array;
    verbosity?: number;
  }) => { promise: Promise<PdfjsDocument> };
};

type PdfjsDocument = {
  numPages: number;
  getPage: (pageNumber: number) => Promise<{
    getTextContent: () => Promise<{ items: PdfjsTextItem[] }>;
  }>;
};

let pdfjsPromise: Promise<PdfjsModule> | null = null;

/** Base web Expo (`experiments.baseUrl`) — worker servi depuis public/, pas la route. */
const APP_BASE_URL = '/srs/';

function resolveWorkerSrc(version: string): string {
  // Toujours ancré sur la base de l'app (`/srs/`), jamais sur document.baseURI
  // (sinon /srs/preuves/… → 404 pour pdf.worker.min.mjs sur GitHub Pages).
  if (typeof window !== 'undefined' && window.location?.origin) {
    try {
      return new URL('pdf.worker.min.mjs', `${window.location.origin}${APP_BASE_URL}`)
        .href;
    } catch {
      // ignore
    }
  }
  // Secours CDN piné (navigateur hors Pages / tests).
  return `https://unpkg.com/pdfjs-dist@${version}/build/pdf.worker.min.mjs`;
}

async function loadPdfjs(): Promise<PdfjsModule> {
  if (!pdfjsPromise) {
    pdfjsPromise = (async () => {
      const mod = (await import('pdfjs-dist')) as unknown as PdfjsModule;
      // Évite le bug Metro `import.meta.url` pour le worker.
      mod.GlobalWorkerOptions.workerSrc = resolveWorkerSrc(mod.version);
      return mod;
    })();
  }
  return pdfjsPromise;
}

function itemsToText(items: PdfjsTextItem[]): string {
  let out = '';
  for (const item of items) {
    if (!item || typeof item.str !== 'string') {
      continue;
    }
    out += item.str;
    if (item.hasEOL) {
      out += '\n';
    } else if (item.str && !item.str.endsWith(' ')) {
      out += ' ';
    }
  }
  return out.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

/**
 * Découpe un texte PDF en blocs candidats (pages / paragraphes / entrées datées).
 */
export function splitPdfTextIntoBlocks(text: string): string[] {
  const cleaned = text.replace(/\r\n/g, '\n').trim();
  if (!cleaned) {
    return [];
  }

  const byPage = cleaned
    .split(/\f+/)
    .map((part) => part.trim())
    .filter(Boolean);
  const seeds = byPage.length > 1 ? byPage : [cleaned];
  const blocks: string[] = [];

  for (const seed of seeds) {
    const paragraphs = seed
      .split(/\n{2,}/)
      .map((part) => part.trim())
      .filter((part) => part.length >= 4);

    if (paragraphs.length > 1) {
      blocks.push(...paragraphs);
      continue;
    }

    // Nouvelle entrée potentielle avant chaque date en début de ligne.
    const dated = seed
      .split(
        /(?=(?:^|\n)\s*(?:\d{2}[./-]\d{2}[./-]\d{4}|\d{4}[./-]\d{2}[./-]\d{2}))/,
      )
      .map((part) => part.trim())
      .filter((part) => part.length >= 4);

    if (dated.length > 1) {
      blocks.push(...dated);
      continue;
    }

    blocks.push(seed);
  }

  return blocks;
}

function blockLooksUseful(block: string): boolean {
  const cleaned = stripCpamTiersPayantLines(block);
  if (!cleaned) {
    return false;
  }
  return extractDate(cleaned) != null || extractAmountCents(cleaned) != null;
}

/**
 * Parse un PDF textuel en lignes date / montant / intitulé.
 * Les PDF scannés (sans couche texte) renvoient [].
 */
export async function parsePdfBuffer(
  data: ArrayBuffer,
  proofType: ProofType,
  careCategory?: CareImportCategory,
  options?: ParseCpamReleveOptions,
): Promise<PdfParseResult> {
  const pdfjs = await loadPdfjs();
  const loadingTask = pdfjs.getDocument({
    data: data.slice(0),
    verbosity: 0,
  });
  const pdf = await loadingTask.promise;

  const pageTexts: string[] = [];
  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
    const page = await pdf.getPage(pageNumber);
    const content = await page.getTextContent();
    const pageText = itemsToText(content.items);
    if (pageText) {
      pageTexts.push(pageText);
    }
  }

  const fullText = pageTexts.join('\f');
  if (!fullText.trim()) {
    return { rows: [], paymentTotals: [] };
  }

  if (proofType === 'virement_banque' && looksLikeBanqueReleve(fullText)) {
    const banque = parseBanqueReleveDetailed(fullText);
    return {
      paymentTotals: [],
      excludedCount: banque.excludedCount,
      rows: banque.rows.map((parsed) => ({
        date: parsed.date,
        amountCents: parsed.amountCents,
        label: parsed.label,
        confidence: Math.max(0.55, parsed.confidence),
        rawText: banqueCreditRawSummary(parsed),
        ocrSource: 'pdf' as const,
        bankSource: 'cpam' as const,
        bankClassification: 'libelle' as const,
      })),
    };
  }

  // Relevé CPAM : parseur tabulaire (versé, codes PH7/HD7/HDR/FRT), pas l’heuristique générique.
  if (
    (proofType === 'releve_cpam' || looksLikeCpamReleve(fullText)) &&
    looksLikeCpamReleve(fullText)
  ) {
    // Conserver `\f` : le parseur CPAM retire en-têtes/pieds page par page.
    // Relevé mensuel : pas de filtre Consultation / Pharmacie.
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
        rows: parsedReleve.rows.map((parsed) => ({
          ...parsed,
          confidence: Math.max(0.55, parsed.confidence),
          rawText: [parsed.date, parsed.label, parsed.reference, parsed.natureCode]
            .filter(Boolean)
            .join(' · '),
          ocrSource: 'pdf' as const,
        })),
      };
    }
  }

  const blocks = splitPdfTextIntoBlocks(fullText);
  const usefulBlocks = blocks.filter(blockLooksUseful);
  const targets = usefulBlocks.length > 0 ? usefulBlocks : [fullText];

  const results: PdfParsedRow[] = [];
  for (const block of targets) {
    // Tiers payant seul → aucune entrée ; sinon retirer ces lignes du bloc.
    if (isCpamTiersPayantLine(block) || !stripCpamTiersPayantLines(block)) {
      continue;
    }
    const cleaned = stripCpamTiersPayantLines(block);
    const lines = cleaned
      .split(/\n+/)
      .map((line) => line.trim())
      .filter(Boolean);
    const parsed = parseOcrText(lines.length > 0 ? lines : [cleaned], proofType);
    if (parsed.confidence === 0 && parsed.date == null && parsed.amountCents == null) {
      continue;
    }
    if (
      parsed.date == null &&
      parsed.amountCents == null &&
      cleaned.replace(/\s/g, '').length < 8
    ) {
      continue;
    }
    results.push({
      date: parsed.date,
      amountCents: parsed.amountCents,
      label: parsed.label,
      reference: parsed.reference,
      natureCode: parsed.natureCode,
      confidence: Math.max(0.4, parsed.confidence),
      rawText: cleaned,
      ocrSource: 'pdf',
    });
  }

  if (!careCategory || !careCategoryAppliesToProofType(proofType)) {
    return { rows: results, paymentTotals: [] };
  }
  return {
    rows: filterRowsByCareCategory(results, careCategory),
    paymentTotals: [],
  };
}
