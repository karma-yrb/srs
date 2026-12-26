/**
 * Rapprochement déterministe des retenues CPAM (participations forfaitaires
 * et franchises) déjà prélevées — immédiates (même relevé / même réf) ou
 * différées (plusieurs mois après).
 *
 * Règles métier :
 * - Aucune probabilité inventée : le résultat est exact (`unique`, `ambiguous`,
 *   `none` ou `missing_date`).
 * - Rien n’est lié sans confirmation humaine.
 * - Un soin qui a déjà une ligne CPAM reste proposé (le rattachement met son
 *   montant CPAM au net).
 */

import {
  isCpamDestinatairePayment,
  isCpamInformationLine,
} from '@/domain/cpam/cpamLineRole';
import {
  isConsultationNatureCode,
  isPharmacyNatureCode,
  lookupNatureCode,
  natureFamily,
  normalizeNatureCode,
} from '@/domain/cpam/cpamNatureCodes';
import { normalizeCpamOperationNumber } from '@/domain/cpam/cpamPersistedFields';
import {
  collectMatchSpecs,
  specialtyIdsFromLabel,
} from '@/domain/soin/careLabelMatch';
import { normalizeCareExpenseCategory } from '@/domain/soin/careExpenseCategory';
import type { ExtractedLine } from '@/types/preuve';
import type { CareExpense, CpamReimbursement } from '@/types/remboursement';
import { isValidCalendarDate, toStorageDate } from '@/utils/date';
import { normalizeSearchText } from '@/utils/text';

export type CpamRetenueKind = 'immediate' | 'differee';

export type RetenueCareMatchStatus =
  | 'unique'
  | 'ambiguous'
  | 'none'
  | 'missing_date';

export type RetenueDisplayKeys = {
  /** Date ISO de l’acte d’origine (ou reprise de la même réf). */
  actDate?: string;
  /** Vrai si la date a été reprise de l’acte de la même référence. */
  actDateFromSameRef: boolean;
  /** Nature lisible (ex. PHARMACIE, C GENERALISTE, G, ACTE D IMAGERIE, PFH). */
  nature: string;
  /** Nom du bénéficiaire (affichage uniquement, jamais stocké sur la ligne). */
  beneficiaryName?: string;
  amountCents?: number;
  /** Numéro à 10 chiffres écrit sur la retenue différée, s’il est présent. */
  operationNumber?: string;
  /** Référence de bloc pour une retenue immédiate. */
  reference?: string;
};

export type RetenueCareMatchResult = {
  kind: CpamRetenueKind;
  status: RetenueCareMatchStatus;
  matches: CareExpense[];
  keys: RetenueDisplayKeys;
  explanation: string;
  /** Acte frère dans le même bloc (même réf) pour une retenue immédiate. */
  sameRefAct?: ExtractedLine;
};

const RETENUE_CODES = new Set(['FRT', 'FRR', 'PFH', 'PFT', 'PFR']);

function normalizeRef(raw: string | undefined | null): string | undefined {
  if (!raw) {
    return undefined;
  }
  const trimmed = raw.trim().replace(/[\u00a0\u202f]/g, ' ');
  if (!trimmed) {
    return undefined;
  }
  const spaced = trimmed.match(
    /\b(?:r[eé]f(?:[eé]rence)?[:\s-]*)?(\d{4})\s+(\d{10,})\b/i,
  );
  if (spaced) {
    return `${spaced[1]}-${spaced[2]}`;
  }
  const dashed = trimmed.match(/\b(\d{4})[-_/](\d{10,})\b/);
  if (dashed) {
    return `${dashed[1]}-${dashed[2]}`;
  }
  return trimmed.replace(/\s+/g, '-').toUpperCase();
}

/** Retenue CPAM déjà prélevée (distincte des « à retenir » et « pour information »). */
export function isCpamPreleveeRetenue(
  line: Pick<
    ExtractedLine,
    | 'proofType'
    | 'section'
    | 'role'
    | 'label'
    | 'amountCents'
    | 'natureCode'
    | 'operationNumber'
  >,
): boolean {
  if (line.proofType !== 'releve_cpam') {
    return false;
  }
  if (isCpamInformationLine(line) || isCpamDestinatairePayment(line)) {
    return false;
  }
  if (line.role === 'retenue_prelevee') {
    return true;
  }
  if (line.amountCents != null && line.amountCents < 0) {
    return true;
  }
  const code = normalizeNatureCode(line.natureCode);
  return Boolean(code && RETENUE_CODES.has(code));
}

/**
 * Retenue différée déjà prélevée (sur un relevé ultérieur, avec numéro à 10
 * chiffres ou mention « différée »). Sa `réf` est celle du bloc de prélèvement,
 * jamais celle de l’acte d’origine.
 */
export function isDeferredCpamRetenue(
  line: Pick<
    ExtractedLine,
    | 'proofType'
    | 'section'
    | 'role'
    | 'label'
    | 'amountCents'
    | 'natureCode'
    | 'operationNumber'
  >,
): boolean {
  if (!isCpamPreleveeRetenue(line)) {
    return false;
  }
  if (normalizeCpamOperationNumber(line.operationNumber)) {
    return true;
  }
  return /diff[eé]r[eé]e/i.test(line.label ?? '');
}

/** Retenue immédiate écrite sous un acte du même relevé (PFH, FRR, PFR…). */
export function isImmediateCpamRetenue(
  line: Pick<
    ExtractedLine,
    | 'proofType'
    | 'section'
    | 'role'
    | 'label'
    | 'amountCents'
    | 'natureCode'
    | 'operationNumber'
  >,
): boolean {
  return isCpamPreleveeRetenue(line) && !isDeferredCpamRetenue(line);
}

/**
 * Extrait la nature écrite sur la ligne de retenue (sans PII).
 * Ex. `franchise différée · PHARMACIE 15% (FRT)` → `PHARMACIE 15%`.
 * Ex. `participation forfaitaire différée · C GENERALISTE (PFT)` → `C GENERALISTE`.
 */
export function extractRetenueNature(
  line: Pick<ExtractedLine, 'label' | 'natureCode'>,
): string {
  const raw = (line.label ?? '').trim();
  const strippedCode = raw.replace(/\s*\([^)]*\)\s*$/, '').trim();

  const sepMatch = strippedCode.match(
    /^(?:franchise|participation\s+forfaitaire)\s+diff[eé]r[eé]e\s*[·:-]\s*(.+)$/i,
  );
  if (sepMatch?.[1]?.trim()) {
    return sepMatch[1].trim();
  }

  if (/^franchise\s+diff[eé]r[eé]e\s+pharmacie$/i.test(strippedCode)) {
    return 'PHARMACIE';
  }
  if (/^participation\s+forfaitaire\s+diff[eé]r[eé]e$/i.test(strippedCode)) {
    return 'Participation forfaitaire';
  }
  if (strippedCode) {
    const code = normalizeNatureCode(line.natureCode);
    if (code && !raw.toUpperCase().includes(`(${code})`)) {
      return `${strippedCode} (${code})`;
    }
    return raw;
  }

  const code = normalizeNatureCode(line.natureCode);
  const info = lookupNatureCode(code);
  if (info) {
    return `${info.label} (${info.code})`;
  }
  return code ?? 'Retenue CPAM';
}

function isNonRetenueCpamAct(line: ExtractedLine): boolean {
  if (line.proofType !== 'releve_cpam') {
    return false;
  }
  if (isCpamPreleveeRetenue(line) || line.role === 'retenue_constatee') {
    return false;
  }
  const code = normalizeNatureCode(line.natureCode);
  if (code && RETENUE_CODES.has(code)) {
    return false;
  }
  return true;
}

/** Trouve l’acte frère de la même référence pour une retenue immédiate. */
export function findSameRefActForRetenue(
  line: ExtractedLine,
  allLines: ExtractedLine[],
): ExtractedLine | undefined {
  if (!isImmediateCpamRetenue(line)) {
    return undefined;
  }
  const refKey = normalizeRef(line.reference);
  if (!refKey) {
    return undefined;
  }
  const candidates = allLines.filter(
    (item) =>
      item.id !== line.id &&
      item.proofType === 'releve_cpam' &&
      item.validationStatus !== 'ignoree' &&
      !isDeferredCpamRetenue(item) &&
      normalizeRef(item.reference) === refKey &&
      isNonRetenueCpamAct(item),
  );
  if (candidates.length === 0) {
    return undefined;
  }
  return (
    candidates.find((item) => Boolean(item.careExpenseId) && Boolean(item.date)) ??
    candidates.find((item) => Boolean(item.date)) ??
    candidates[0]
  );
}

/**
 * Règle 1 : si une retenue immédiate n’a pas de date, reprendre la date de
 * l’acte de la même référence.
 */
export function resolveRetenueActDate(
  line: ExtractedLine,
  allLines: ExtractedLine[],
): { date?: string; fromSameRef: boolean; sameRefAct?: ExtractedLine } {
  const sameRefAct = findSameRefActForRetenue(line, allLines);
  const direct = line.date ? toStorageDate(line.date) : '';
  if (direct && isValidCalendarDate(direct)) {
    return { date: direct, fromSameRef: false, sameRefAct };
  }
  const inherited = sameRefAct?.date ? toStorageDate(sameRefAct.date) : '';
  if (inherited && isValidCalendarDate(inherited)) {
    return { date: inherited, fromSameRef: true, sameRefAct };
  }
  return { date: undefined, fromSameRef: false, sameRefAct };
}

type NatureTarget =
  | { kind: 'pharmacie'; rate15: boolean }
  | { kind: 'generaliste' }
  | { kind: 'specialiste'; specificOnly: boolean }
  | { kind: 'imagerie' }
  | { kind: 'analyse' }
  | { kind: 'auxiliaire' }
  | { kind: 'transport' }
  | { kind: 'medical_pf' }
  | { kind: 'custom'; normalized: string };

function classifyRetenueNature(
  natureText: string,
  natureCode: string | undefined,
): NatureTarget {
  const norm = normalizeSearchText(natureText, 'spaces');
  const code = normalizeNatureCode(natureCode);

  if (/\bpharmacie\b|officine/.test(norm)) {
    return { kind: 'pharmacie', rate15: /15\s*%|\b15\b/.test(norm) };
  }
  if (
    norm === 'g' ||
    /\bc\s*generaliste\b|\bgeneraliste\b|\bmedecin\s+traitant\b/.test(norm)
  ) {
    return { kind: 'generaliste' };
  }
  if (
    norm === 'adi' ||
    /\bimagerie\b|\bradio(?:logie|graphie)?\b|\birm\b|\bscanner\b|\bechographie\b/.test(
      norm,
    )
  ) {
    return { kind: 'imagerie' };
  }
  if (
    /\bc\s*specifique\b|\bspecifique\b/.test(norm) ||
    norm === 'apc'
  ) {
    return { kind: 'specialiste', specificOnly: true };
  }
  if (
    /\bconsultation\s+spe\b|\bspecialiste\b|\bpsychiatre\b|\bpsy\b/.test(norm) ||
    norm === 'cs' ||
    norm === 'cnp' ||
    norm === 'cnpmcs'
  ) {
    return { kind: 'specialiste', specificOnly: false };
  }
  if (
    norm === 'b' ||
    /\bbiologie\b|\banalyse\b|\blabo(?:ratoire)?\b/.test(norm)
  ) {
    return { kind: 'analyse' };
  }
  if (/\binfirmier\b|\bkine\b|\bauxiliaire\b|\bami\b|\bamk\b/.test(norm)) {
    return { kind: 'auxiliaire' };
  }
  if (/\btransport\b|\btaxi\b|\bambulance\b|\bvsl\b/.test(norm)) {
    return { kind: 'transport' };
  }

  if (code === 'FRT' || code === 'FRR') {
    return { kind: 'pharmacie', rate15: false };
  }
  if (
    code === 'PFH' ||
    code === 'PFT' ||
    code === 'PFR' ||
    /\bparticipation\s+forfaitaire\b/.test(norm)
  ) {
    return { kind: 'medical_pf' };
  }
  if (code) {
    if (isPharmacyNatureCode(code)) {
      return { kind: 'pharmacie', rate15: code === 'PH2' };
    }
    if (code === 'G' || code === 'C') {
      return { kind: 'generaliste' };
    }
    if (code === 'CS' || code === 'APC' || code === 'CNP' || code === 'CNPMCS') {
      return { kind: 'specialiste', specificOnly: code === 'APC' };
    }
    if (code === 'ADI') {
      return { kind: 'imagerie' };
    }
    if (code === 'B') {
      return { kind: 'analyse' };
    }
  }
  return { kind: 'custom', normalized: norm };
}

function careLinkedCpamActLines(
  careId: string,
  allLines: ExtractedLine[],
): ExtractedLine[] {
  return allLines.filter(
    (item) =>
      item.careExpenseId === careId &&
      item.proofType === 'releve_cpam' &&
      item.validationStatus !== 'ignoree' &&
      isNonRetenueCpamAct(item),
  );
}

function careMatchesActDate(
  care: CareExpense,
  actDate: string,
  linkedActs: ExtractedLine[],
): boolean {
  if (toStorageDate(care.careDate) === actDate) {
    return true;
  }
  return linkedActs.some((item) => toStorageDate(item.date) === actDate);
}

function careMatchesNatureTarget(
  care: CareExpense,
  target: NatureTarget,
  linkedActs: ExtractedLine[],
  careTagLabels: string[],
): { matches: boolean; refinedMatch: boolean } {
  const category = normalizeCareExpenseCategory(care.category);
  const careText = [care.label, care.practitioner, ...careTagLabels]
    .filter(Boolean)
    .join(' ');
  const careNorm = normalizeSearchText(careText, 'spaces');
  const careSpecs = collectMatchSpecs({
    label: care.label,
    practitioner: care.practitioner,
    category: care.category,
    tagLabels: careTagLabels,
  });
  const actCodes = linkedActs
    .map((item) => normalizeNatureCode(item.natureCode))
    .filter((code): code is string => Boolean(code));
  const actLabelsNorm = linkedActs
    .map((item) => normalizeSearchText(item.label, 'spaces'))
    .filter(Boolean);

  const isPharmacy =
    category === 'pharmacie' ||
    careSpecs.includes('pharmacie') ||
    /pharma|officine|ordonnance/.test(careNorm) ||
    actCodes.some((code) => {
      const fam = natureFamily(code);
      return fam === 'pharmacie' || fam === 'honoraire_dispensation';
    }) ||
    actLabelsNorm.some((label) => /\bpharmacie\b/.test(label));

  const isGeneraliste =
    category === 'generaliste' ||
    careSpecs.includes('generaliste') ||
    actCodes.includes('G') ||
    actCodes.includes('C') ||
    actLabelsNorm.some((label) => /\bgeneraliste\b/.test(label));

  const isImagerie =
    category === 'imagerie' ||
    careSpecs.includes('imagerie') ||
    careSpecs.includes('radiologie') ||
    /\bimagerie\b|\bradio|\birm\b|\bscanner\b|\bechograph|\bmammograph/.test(
      careNorm,
    ) ||
    actCodes.includes('ADI') ||
    actLabelsNorm.some((label) =>
      /\bimagerie\b|\bradio|\birm\b|\bscanner\b|\bechograph/.test(label),
    );

  const isAnalyse =
    category === 'analyse' ||
    careSpecs.includes('analyse') ||
    actCodes.includes('B') ||
    /\bbiologie\b|\banalyse\b|\blabo/.test(careNorm) ||
    actLabelsNorm.some((label) => /\bbiologie\b|\banalyse\b/.test(label));

  const isSpecialiste =
    category === 'specialiste' ||
    careSpecs.some((spec) =>
      [
        'specialiste',
        'orl',
        'ophtalmo',
        'dermato',
        'cardio',
        'dentaire',
        'kine',
        'gyneco',
        'pediatre',
        'sagefemme',
        'psy',
      ].includes(spec),
    ) ||
    actCodes.some((code) => ['CS', 'APC', 'CNP', 'CNPMCS'].includes(code)) ||
    actLabelsNorm.some((label) =>
      /\bspecialiste\b|\bpsychiatre\b|\bc\s*specifique\b|\bconsultation\s+spe\b/.test(
        label,
      ),
    );

  const isGenericConsult =
    category === 'autre' &&
    careSpecs.length === 0 &&
    !isPharmacy &&
    !isImagerie &&
    !isAnalyse &&
    /\b(consult|medecin|docteur|dr)\b/.test(careNorm);

  switch (target.kind) {
    case 'pharmacie': {
      if (!isPharmacy) {
        return { matches: false, refinedMatch: false };
      }
      if (!target.rate15) {
        return { matches: true, refinedMatch: false };
      }
      const has15 =
        /15\s*%/.test(careNorm) ||
        linkedActs.some(
          (item) =>
            normalizeNatureCode(item.natureCode) === 'PH2' ||
            item.ratePercent === 15 ||
            /15\s*%/.test(item.label ?? ''),
        );
      return { matches: true, refinedMatch: has15 };
    }
    case 'generaliste': {
      const ok = isGeneraliste || isGenericConsult;
      return { matches: ok, refinedMatch: false };
    }
    case 'specialiste': {
      if (!isSpecialiste && !isGenericConsult) {
        return { matches: false, refinedMatch: false };
      }
      if (!target.specificOnly) {
        return { matches: true, refinedMatch: false };
      }
      const hasSpecific =
        /\bspecifique\b/.test(careNorm) ||
        actCodes.includes('APC') ||
        actLabelsNorm.some((label) => /\bspecifique\b/.test(label));
      return { matches: true, refinedMatch: hasSpecific };
    }
    case 'imagerie':
      return { matches: isImagerie, refinedMatch: isImagerie };
    case 'analyse':
      return { matches: isAnalyse, refinedMatch: isAnalyse };
    case 'auxiliaire': {
      const ok =
        /\binfirmier\b|\bide\b|\bkine\b|\bauxiliaire\b/.test(careNorm) ||
        specialtyIdsFromLabel(careText).some((id) => id === 'infirmier' || id === 'kine') ||
        actCodes.includes('AMI');
      return { matches: ok, refinedMatch: ok };
    }
    case 'transport': {
      const ok = /\btransport\b|\btaxi\b|\bambulance\b|\bvsl\b/.test(careNorm);
      return { matches: ok, refinedMatch: ok };
    }
    case 'medical_pf': {
      // Participation forfaitaire : médecins (généraliste, spécialiste), imagerie, biologie — jamais pharmacie.
      if (isPharmacy) {
        return { matches: false, refinedMatch: false };
      }
      const ok =
        isGeneraliste ||
        isSpecialiste ||
        isImagerie ||
        isAnalyse ||
        isGenericConsult ||
        actCodes.some((code) => isConsultationNatureCode(code) || code === 'ADI' || code === 'B');
      return { matches: ok, refinedMatch: ok };
    }
    case 'custom': {
      if (!target.normalized) {
        return { matches: false, refinedMatch: false };
      }
      const ok =
        careNorm.includes(target.normalized) ||
        actLabelsNorm.some((label) => label.includes(target.normalized));
      return { matches: ok, refinedMatch: ok };
    }
  }
}

function caresAlreadyLinkedToSameRef(input: {
  reference: string | undefined;
  scopedCares: CareExpense[];
  allLines: ExtractedLine[];
  cpamReimbursements: CpamReimbursement[];
}): CareExpense[] {
  const refKey = normalizeRef(input.reference);
  if (!refKey) {
    return [];
  }
  const careIds = new Set<string>();
  for (const item of input.allLines) {
    if (
      item.proofType === 'releve_cpam' &&
      item.careExpenseId &&
      item.validationStatus !== 'ignoree' &&
      !isDeferredCpamRetenue(item) &&
      normalizeRef(item.reference) === refKey
    ) {
      careIds.add(item.careExpenseId);
    }
  }
  for (const cpam of input.cpamReimbursements) {
    if (normalizeRef(cpam.reference) === refKey) {
      careIds.add(cpam.careExpenseId);
    }
  }
  for (const care of input.scopedCares) {
    if (
      care.notes &&
      (care.notes.includes(refKey) ||
        care.notes.includes(refKey.replace('-', ' ')))
    ) {
      careIds.add(care.id);
    }
  }
  return input.scopedCares.filter((care) => careIds.has(care.id));
}

function sortCares(cares: CareExpense[]): CareExpense[] {
  return [...cares].sort((a, b) => {
    const dateCmp = a.careDate.localeCompare(b.careDate);
    if (dateCmp !== 0) {
      return dateCmp;
    }
    return a.amountPaidCents - b.amountPaidCents;
  });
}

/**
 * Retrouve les soins correspondant à une retenue CPAM déjà prélevée
 * (immédiate ou différée), sans inventer de probabilité.
 */
export function matchRetenueToCares(input: {
  line: ExtractedLine;
  cares: CareExpense[];
  allLines: ExtractedLine[];
  cpamReimbursements: CpamReimbursement[];
  beneficiaryId?: string;
  beneficiaryName?: string;
  careTagLabelsById?: Record<string, string[]>;
}): RetenueCareMatchResult | null {
  const { line } = input;
  if (!isCpamPreleveeRetenue(line)) {
    return null;
  }

  const kind: CpamRetenueKind = isDeferredCpamRetenue(line)
    ? 'differee'
    : 'immediate';
  const beneficiaryId = line.beneficiaryId ?? input.beneficiaryId;
  const scopedCares = beneficiaryId
    ? input.cares.filter((care) => care.beneficiaryId === beneficiaryId)
    : input.cares;

  const resolvedDate = resolveRetenueActDate(line, input.allLines);
  const actDate = resolvedDate.date;
  const sameRefAct = resolvedDate.sameRefAct;
  const nature = extractRetenueNature(line);
  const operationNumber = normalizeCpamOperationNumber(line.operationNumber);

  const keys: RetenueDisplayKeys = {
    actDate,
    actDateFromSameRef: resolvedDate.fromSameRef,
    nature,
    beneficiaryName: input.beneficiaryName,
    amountCents: line.amountCents,
    operationNumber,
    reference: kind === 'immediate' ? line.reference : undefined,
  };

  // Règle 1 : retenue immédiate — si l’acte de la même réf est déjà rattaché
  // à un soin (même avec une ligne CPAM existante), proposer directement ce soin.
  if (kind === 'immediate' && line.reference) {
    const byRef = sortCares(
      caresAlreadyLinkedToSameRef({
        reference: line.reference,
        scopedCares,
        allLines: input.allLines,
        cpamReimbursements: input.cpamReimbursements,
      }),
    );
    if (byRef.length === 1) {
      return {
        kind,
        status: 'unique',
        matches: byRef,
        keys,
        sameRefAct,
        explanation:
          'Même bloc (même référence) que l’acte déjà rattaché à ce soin. Confirmez pour rattacher la retenue et mettre le montant CPAM au net.',
      };
    }
    if (byRef.length > 1) {
      return {
        kind,
        status: 'ambiguous',
        matches: byRef,
        keys,
        sameRefAct,
        explanation:
          'Plusieurs soins portent cette référence. Choisissez le soin concerné.',
      };
    }
  }

  if (!actDate) {
    return {
      kind,
      status: 'missing_date',
      matches: [],
      keys,
      sameRefAct,
      explanation:
        'Date de l’acte absente : saisissez la date de l’acte d’origine pour retrouver le soin, ou demandez la liste complète des soins.',
    };
  }

  // Pour une retenue immédiate avec acte frère dans le même bloc, la nature de
  // l’acte frère est plus précise que « PFH » seul.
  const target =
    kind === 'immediate' && sameRefAct
      ? classifyRetenueNature(sameRefAct.label ?? nature, sameRefAct.natureCode)
      : classifyRetenueNature(nature, line.natureCode);

  const candidates: { care: CareExpense; refined: boolean }[] = [];
  for (const care of scopedCares) {
    const linkedActs = careLinkedCpamActLines(care.id, input.allLines);
    if (!careMatchesActDate(care, actDate, linkedActs)) {
      continue;
    }
    const careTagLabels = input.careTagLabelsById?.[care.id] ?? [];
    const check = careMatchesNatureTarget(
      care,
      target,
      linkedActs,
      careTagLabels,
    );
    if (check.matches) {
      candidates.push({ care, refined: check.refinedMatch });
    }
  }

  // Si un critère écrit sur le relevé (ex. PHARMACIE 15% → PH2, ou C. SPECIFIQUE → APC)
  // distingue une partie des candidats, ne garder que ceux qui y correspondent.
  const refined = candidates.filter((item) => item.refined);
  const finalCares = sortCares(
    (refined.length > 0 && refined.length < candidates.length
      ? refined
      : candidates
    ).map((item) => item.care),
  );

  if (finalCares.length === 1) {
    const hasCpam = input.cpamReimbursements.some(
      (item) => item.careExpenseId === finalCares[0].id,
    );
    const sameBlockNote =
      kind === 'immediate' && sameRefAct
        ? 'Retenue dans le même bloc que l’acte : un seul soin correspond. '
        : 'Un seul soin correspond (date de l’acte, nature et bénéficiaire). ';
    const cpamNote = hasCpam
      ? 'Ce soin a déjà une ligne CPAM : après confirmation, son montant CPAM deviendra le net.'
      : 'Rien n’est lié sans votre confirmation.';
    return {
      kind,
      status: 'unique',
      matches: finalCares,
      keys,
      sameRefAct,
      explanation: `${sameBlockNote}${cpamNote}`,
    };
  }

  if (finalCares.length > 1) {
    return {
      kind,
      status: 'ambiguous',
      matches: finalCares,
      keys,
      sameRefAct,
      explanation: `${finalCares.length} soins correspondent à cette date, cette nature et ce bénéficiaire. Le relevé ne les départage pas : choisissez le soin concerné.`,
    };
  }

  return {
    kind,
    status: 'none',
    matches: [],
    keys,
    sameRefAct,
    explanation:
      'Aucun soin trouvé pour cette date, cette nature et ce bénéficiaire, souvent parce que l’acte d’origine n’est pas encore importé.',
  };
}
