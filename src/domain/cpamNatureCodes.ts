/**
 * Table fermée des codes nature CPAM (relevé assuré).
 * Classification de ligne — pas une clé de rapprochement (voir `réf`).
 * Sources : Ameli pharmacien, circulaire PH, NGAP courant, guides décompte.
 */

export type CpamNatureFamily =
  | 'pharmacie'
  | 'honoraire_dispensation'
  | 'retenue'
  | 'consultation'
  | 'acte_technique'
  | 'autre';

export type CpamNatureCodeInfo = {
  code: string;
  family: CpamNatureFamily;
  /** Libellé court pour l’UI / regroupement. */
  label: string;
};

/** Codes pharmacie / honoraires / retenues / consultations courantes. */
export const CPAM_NATURE_CODES: Record<string, CpamNatureCodeInfo> = {
  PH1: { code: 'PH1', family: 'pharmacie', label: 'Pharmacie' },
  PH2: { code: 'PH2', family: 'pharmacie', label: 'Pharmacie' },
  PH4: { code: 'PH4', family: 'pharmacie', label: 'Pharmacie' },
  PH7: { code: 'PH7', family: 'pharmacie', label: 'Pharmacie' },
  PHN: { code: 'PHN', family: 'pharmacie', label: 'Pharmacie non remboursable' },
  PG7: { code: 'PG7', family: 'pharmacie', label: 'Pharmacie générique' },
  PMR: { code: 'PMR', family: 'pharmacie', label: 'Préparation magistrale' },
  HD1: { code: 'HD1', family: 'honoraire_dispensation', label: 'Honoraire dispensation' },
  HD2: { code: 'HD2', family: 'honoraire_dispensation', label: 'Honoraire dispensation' },
  HD4: { code: 'HD4', family: 'honoraire_dispensation', label: 'Honoraire dispensation' },
  HD7: { code: 'HD7', family: 'honoraire_dispensation', label: 'Honoraire dispensation' },
  HG1: { code: 'HG1', family: 'honoraire_dispensation', label: 'Honoraire grand conditionnement' },
  HG2: { code: 'HG2', family: 'honoraire_dispensation', label: 'Honoraire grand conditionnement' },
  HG4: { code: 'HG4', family: 'honoraire_dispensation', label: 'Honoraire grand conditionnement' },
  HG7: { code: 'HG7', family: 'honoraire_dispensation', label: 'Honoraire grand conditionnement' },
  HDR: { code: 'HDR', family: 'honoraire_dispensation', label: 'Honoraire médicament remboursable' },
  HDA: { code: 'HDA', family: 'honoraire_dispensation', label: 'Honoraire âge' },
  HDE: { code: 'HDE', family: 'honoraire_dispensation', label: 'Honoraire spécifique' },
  HC: { code: 'HC', family: 'honoraire_dispensation', label: 'Honoraire complexe' },
  FRT: { code: 'FRT', family: 'retenue', label: 'Franchise à retenir' },
  FRR: { code: 'FRR', family: 'retenue', label: 'Franchise retenue' },
  PFH: { code: 'PFH', family: 'retenue', label: 'Participation forfaitaire' },
  /** Ameli « participation forfaitaire à retenir » — alias métier de PFH. */
  PFT: { code: 'PFT', family: 'retenue', label: 'Participation forfaitaire à retenir' },
  PFR: { code: 'PFR', family: 'retenue', label: 'Participation forfaitaire retenue' },
  G: { code: 'G', family: 'consultation', label: 'Généraliste' },
  C: { code: 'C', family: 'consultation', label: 'Consultation' },
  CNP: { code: 'CNP', family: 'consultation', label: 'Psychiatre' },
  CNPMCS: { code: 'CNPMCS', family: 'consultation', label: 'Urgence psychiatre' },
  CS: { code: 'CS', family: 'consultation', label: 'Consultation spécialiste' },
  APC: { code: 'APC', family: 'consultation', label: 'Avis ponctuel de consultant' },
  ADI: { code: 'ADI', family: 'acte_technique', label: 'Imagerie' },
  /** Majoration acte unique (souvent suivie d’un « réglé le … au destinataire »). */
  MAU: { code: 'MAU', family: 'acte_technique', label: 'Majoration acte unique' },
  PSS: { code: 'PSS', family: 'acte_technique', label: 'Téléséance' },
  APS: { code: 'APS', family: 'acte_technique', label: 'Séance' },
  UPH: { code: 'UPH', family: 'pharmacie', label: 'Urgence pharmacie' },
  PAN: { code: 'PAN', family: 'pharmacie', label: 'Pansements' },
  AMI: { code: 'AMI', family: 'acte_technique', label: 'Soins infirmiers' },
  B: { code: 'B', family: 'acte_technique', label: 'Acte biologie' },
};

/** Franchise médicale — souvent liée à une délivrance pharmacie. */
const PHARMACY_RETENUE_CODES = new Set(['FRT', 'FRR']);
/** Participation forfaitaire — souvent liée à une consultation. */
const CONSULTATION_RETENUE_CODES = new Set(['PFH', 'PFR', 'PFT']);

/** Normalise un code nature (PH7+PC → PH7 ; PFT → PFT). */
export function normalizeNatureCode(raw: string | undefined | null): string | undefined {
  if (!raw) {
    return undefined;
  }
  const upper = raw.trim().toUpperCase().replace(/\s+/g, '');
  if (!upper) {
    return undefined;
  }
  // Suffixe +PC (participation / ordonnance) fréquent sur décomptes.
  const base = upper.replace(/\+PC$/, '');
  return base || undefined;
}

export function lookupNatureCode(
  raw: string | undefined | null,
): CpamNatureCodeInfo | undefined {
  const code = normalizeNatureCode(raw);
  if (!code) {
    return undefined;
  }
  return CPAM_NATURE_CODES[code];
}

export function natureFamily(
  raw: string | undefined | null,
): CpamNatureFamily {
  return lookupNatureCode(raw)?.family ?? 'autre';
}

/** Lignes rattachables à un événement pharmacie (même `réf`). */
export function isPharmacyNatureCode(raw: string | undefined | null): boolean {
  const code = normalizeNatureCode(raw);
  if (!code) {
    return false;
  }
  if (PHARMACY_RETENUE_CODES.has(code)) {
    return true;
  }
  if (CONSULTATION_RETENUE_CODES.has(code)) {
    return false;
  }
  const family = natureFamily(code);
  return family === 'pharmacie' || family === 'honoraire_dispensation';
}

/** Acte clinique / consultation (proxy « médecin » côté relevé assuré). */
export function isConsultationNatureCode(
  raw: string | undefined | null,
): boolean {
  const code = normalizeNatureCode(raw);
  if (!code) {
    return false;
  }
  if (CONSULTATION_RETENUE_CODES.has(code)) {
    return true;
  }
  return natureFamily(code) === 'consultation';
}

export function natureCodeDisplayLabel(
  raw: string | undefined | null,
): string | undefined {
  const info = lookupNatureCode(raw);
  if (!info) {
    const code = normalizeNatureCode(raw);
    return code;
  }
  return `${info.label} (${info.code})`;
}
