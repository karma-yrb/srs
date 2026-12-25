import { isCpamTiersPayantLine } from '@/domain/cpam/cpamTiersPayant';
import type { ExtractedLine } from '@/types/preuve';

/** Franchise ou participation seulement constatée, pas encore prélevée. */
export function isCpamRetenueARetenirLabel(label?: string): boolean {
  return /(?:franchise|participation\s+forfaitaire)\s+[aà]\s+retenir/i.test(
    label ?? '',
  );
}

/**
 * Ligne « pour information » ou retenue seulement constatée.
 * Ce n’est pas un remboursement versé à l’assuré, ni un virement reçu.
 */
export function isCpamInformationLine(
  line: Pick<ExtractedLine, 'proofType' | 'section' | 'role' | 'label'>,
): boolean {
  if (line.proofType !== 'releve_cpam') {
    return false;
  }
  if (line.section === 'pour_information') {
    return true;
  }
  if (line.role === 'acte_information' || line.role === 'retenue_constatee') {
    return true;
  }
  if (line.label && isCpamTiersPayantLine(line.label)) {
    return true;
  }
  if (isCpamRetenueARetenirLabel(line.label)) {
    return true;
  }
  return false;
}

/** Versement à l’assuré, ou retenue déjà prélevée sur ce versement. */
export function isCpamInsuredLotLine(
  line: Pick<ExtractedLine, 'proofType' | 'section' | 'role' | 'label'>,
): boolean {
  if (line.proofType !== 'releve_cpam' || isCpamInformationLine(line)) {
    return false;
  }
  if (line.role === 'versement_assure' || line.role === 'retenue_prelevee') {
    return true;
  }
  return line.section === 'remboursements';
}

/** « réglé le … au destinataire » : jamais un virement reçu. */
export function isCpamDestinatairePayment(
  line: Pick<ExtractedLine, 'label' | 'proofType'>,
): boolean {
  const text = line.label ?? '';
  return isCpamTiersPayantLine(text);
}
