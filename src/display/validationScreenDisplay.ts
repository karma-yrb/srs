import type { ExtractedLine } from '@/types/preuve';
import { DATE_FIELD_LABEL } from '@/utils/date';

/** Libellé du champ date selon le type de preuve. */
export function validationDateFieldLabel(input: {
  isVirement: boolean;
  isCpam: boolean;
  isMutuelle: boolean;
  hasMutuellePaymentDate: boolean;
}): string {
  if (input.isVirement) {
    return 'Date du crédit bancaire (JJ/MM/AAAA)';
  }
  if (input.isCpam) {
    return 'Date de l’acte (JJ/MM/AAAA)';
  }
  if (input.isMutuelle && input.hasMutuellePaymentDate) {
    return 'Date des soins (JJ/MM/AAAA)';
  }
  return DATE_FIELD_LABEL;
}

/** Sous-titre de l’écran de validation, sans changer le parcours. */
export function validationScreenSubtitle(input: {
  createsCareOnValidate: boolean;
  isVirement: boolean;
  isInformationLine: boolean;
  isDestinataireLine: boolean;
  isCpamLine: boolean;
  isMutuelleLine: boolean;
}): string {
  if (input.createsCareOnValidate) {
    return 'Corrigez les infos et la catégorie, puis Valider pour créer le soin.';
  }
  if (input.isVirement) {
    return 'Virement reçu : vérifiez date, montant et intitulé, puis confirmez une suggestion.';
  }
  if (input.isInformationLine || input.isDestinataireLine) {
    return 'Ligne pour information : enregistrez-la sans la traiter comme un remboursement reçu.';
  }
  if (input.isCpamLine) {
    return 'Vérifiez la date de l’acte, la date du versement Ameli, le montant versé et le détail du calcul, puis validez.';
  }
  if (input.isMutuelleLine) {
    return 'Vérifiez la date des soins, la date du virement, le montant et l’intitulé, puis validez.';
  }
  return 'Corrigez date, montant et intitulé, puis validez.';
}

export function validationSourceLabel(
  ocrSource: ExtractedLine['ocrSource'],
): string {
  if (ocrSource === 'excel') {
    return 'Excel';
  }
  if (ocrSource === 'pdf') {
    return 'PDF';
  }
  if (ocrSource === 'fallback') {
    return 'OCR';
  }
  if (ocrSource === 'manual') {
    return 'saisie';
  }
  return 'native';
}

export function firstSearchParamText(
  value: string | string[] | undefined,
): string | undefined {
  if (typeof value === 'string' && value.trim()) {
    return value.trim();
  }
  if (Array.isArray(value)) {
    const joined = value.filter(Boolean).join('\n').trim();
    return joined || undefined;
  }
  return undefined;
}
