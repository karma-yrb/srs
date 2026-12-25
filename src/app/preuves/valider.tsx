import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { ActionWithHelp } from '@/components/ui/ActionWithHelp';
import { BankTransferSuggestionList } from '@/components/preuves/BankTransferSuggestionList';
import { CpamCalculationAccordion } from '@/components/preuves/CpamCalculationAccordion';
import { CpamDatesBlock } from '@/components/preuves/CpamDatesBlock';
import { PaymentReferenceHint } from '@/components/preuves/PaymentReferenceHint';
import { ChoiceChips } from '@/components/ui/ChoiceChips';
import { FieldEditor } from '@/components/ui/FieldEditor';
import { InfoModal } from '@/components/ui/InfoModal';
import { NoticeBanner } from '@/components/ui/NoticeBanner';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { Screen } from '@/components/ui/Screen';
import { TagPicker } from '@/components/soins/TagPicker';
import {
  CARE_EXPENSE_CATEGORY_OPTIONS,
  normalizeCareExpenseCategory,
  suggestCareExpenseCategory,
} from '@/domain/soin/careExpenseCategory';
import { suggestTagLabelsFromLine } from '@/domain/soin/careTags';
import {
  isCpamDestinatairePayment,
  isCpamInformationLine,
} from '@/domain/cpam/cpamLineRole';
import { formatReferenceMeta } from '@/domain/cpam/cpamMatching';
import { assessImportedCpamBatch } from '@/domain/cpam/cpamReleveCompleteness';
import {
  CPAM_PAYMENT_DATE_FIELD_LABEL,
  cpamLotPaymentDatePrompt,
  cpamLotSiblingLines,
  cpamPaymentDateInputValue,
  cpamPaymentDateRequired,
  parseDateInput,
} from '@/domain/cpam/cpamPaymentDate';
import {
  buildCpamLotCalculation,
  cpamPrincipalAmountLabel,
  datesForCpamLine,
} from '@/display/cpamScreenDisplay';
import {
  suggestBankTransferMatches,
  type BankTransferSuggestion,
} from '@/domain/rapprochement/matchBankTransfer';
import {
  describeDuplicateMatch,
  findDuplicateLines,
} from '@/domain/preuves/duplicateProof';
import { isMissingExtractedAmount } from '@/domain/preuves/extractedAmount';
import {
  matchPaymentToReferenceActs,
  type PaymentReferenceMatch,
} from '@/domain/rapprochement/matchPaymentReference';
import { shouldCreateCareOnValidate } from '@/domain/preuves/validatePaymentCare';
import {
  batchValidationProgress,
  lineIdsInBatch,
  nextPendingValidationInBatch,
} from '@/domain/preuves/validationQueue';
import { useConfirm } from '@/state/ConfirmDialog';
import { useProofStore } from '@/state/ProofStore';
import { colors } from '@/theme/colors';
import {
  BANK_CLASSIFICATION_LABELS,
  PROOF_TYPE_LABELS,
  type ExtractedLine,
} from '@/types/preuve';
import type { CareExpenseCategory } from '@/types/remboursement';
import {
  DATE_FIELD_LABEL,
  formatDisplayDate,
  toInputDate,
  toStorageDate,
} from '@/utils/date';
import { centsToInput, euroInputToCents } from '@/utils/money';

type ValidationContinueMode =
  | 'create_care'
  | 'link_existing'
  | 'classify_only';

/** Après une ligne du lot : enchaîne la suivante à valider, sinon retour Preuves. */
function continueBatchOrPreuves(
  lines: ExtractedLine[],
  batchId: string,
  excludeLineId: string,
) {
  const next = nextPendingValidationInBatch(lines, batchId, excludeLineId);
  if (next) {
    router.replace({
      pathname: '/preuves/valider',
      params: { lineId: next.id },
    });
    return;
  }
  router.replace('/(tabs)/preuves');
}

export default function ValiderOcrScreen() {
  const { lineId, importFailures, importNotice } = useLocalSearchParams<{
    lineId: string;
    importFailures?: string | string[];
    importNotice?: string | string[];
  }>();
  const {
    lines,
    batches,
    activeBeneficiaryId,
    tagVocabulary,
    confirmLineValidation,
    applyCpamLotPaymentDate,
    confirmValidationAndCreateCare,
    ignoreLine,
    deleteLine,
    cancelImportBatch,
    ensureTag,
    careExpenses,
    cpamReimbursements,
    mutualReimbursements,
    bankTransfers,
    linkLineToCare,
    linkBankTransferToCpamReimbursements,
  } = useProofStore();
  const confirm = useConfirm();
  const line = useMemo(
    () => lines.find((item) => item.id === lineId),
    [lineId, lines],
  );
  const importFailuresText = useMemo(() => {
    if (typeof importFailures === 'string' && importFailures.trim()) {
      return importFailures.trim();
    }
    if (Array.isArray(importFailures)) {
      const joined = importFailures.filter(Boolean).join('\n').trim();
      return joined || undefined;
    }
    return undefined;
  }, [importFailures]);
  const batchFailureNote = useMemo(() => {
    if (!line) {
      return undefined;
    }
    const batch = batches.find((item) => item.id === line.batchId);
    const note = batch?.note?.trim();
    if (!note || !note.includes('Échecs partiels')) {
      return undefined;
    }
    return note;
  }, [batches, line]);
  const partialImportMessage = importFailuresText ?? batchFailureNote;
  const importNoticeText = Array.isArray(importNotice)
    ? importNotice.filter(Boolean).join('\n').trim() || undefined
    : importNotice?.trim() || undefined;
  const progress = useMemo(
    () => (line ? batchValidationProgress(lines, line) : null),
    [line, lines],
  );

  const initialCategory = normalizeCareExpenseCategory(
    suggestCareExpenseCategory({
      natureCode: line?.natureCode,
      label: line?.label,
    }) ?? 'autre',
  );
  const [date, setDate] = useState(toInputDate(line?.date));
  const [paymentDate, setPaymentDate] = useState(
    line?.proofType === 'releve_cpam'
      ? cpamPaymentDateInputValue(line?.paymentDate)
      : toInputDate(line?.paymentDate),
  );
  const [amount, setAmount] = useState(centsToInput(line?.amountCents));
  const [label, setLabel] = useState(line?.label ?? '');
  const [reference, setReference] = useState(line?.reference ?? '');
  const [category, setCategory] =
    useState<CareExpenseCategory>(initialCategory);
  const [tagIds, setTagIds] = useState<string[]>([]);
  const [formLineId, setFormLineId] = useState(lineId);
  const [actionHelp, setActionHelp] = useState<{
    title: string;
    message: string;
  } | null>(null);
  const [ackedIncompleteBatchId, setAckedIncompleteBatchId] = useState<
    string | null
  >(null);

  // Remise à zéro des champs à chaque ligne du lot (même écran, lineId qui change).
  if (lineId !== formLineId) {
    setFormLineId(lineId);
    const nextLine = lines.find((item) => item.id === lineId);
    setDate(toInputDate(nextLine?.date));
    setPaymentDate(
      nextLine?.proofType === 'releve_cpam'
        ? cpamPaymentDateInputValue(nextLine?.paymentDate)
        : toInputDate(nextLine?.paymentDate),
    );
    setAmount(centsToInput(nextLine?.amountCents));
    setLabel(nextLine?.label ?? '');
    setReference(nextLine?.reference ?? '');
    setCategory(
      normalizeCareExpenseCategory(
        suggestCareExpenseCategory({
          natureCode: nextLine?.natureCode,
          label: nextLine?.label,
        }) ?? 'autre',
      ),
    );
    setTagIds([]);
  }

  const softTagSuggestions = useMemo(
    () =>
      suggestTagLabelsFromLine({
        natureCode: line?.natureCode,
        label: label || line?.label,
      }),
    [label, line?.label, line?.natureCode],
  );

  const selectedTagLabels = useMemo(() => {
    const byId = new Map(tagVocabulary.map((entry) => [entry.id, entry.label]));
    return tagIds
      .map((id) => byId.get(id))
      .filter((item): item is string => Boolean(item));
  }, [tagIds, tagVocabulary]);

  const amountCents = euroInputToCents(amount);
  const duplicates = useMemo(() => {
    if (!line) {
      return [];
    }
    return findDuplicateLines(
      {
        date,
        amountCents,
        label,
        reference,
        beneficiaryId: line.beneficiaryId ?? activeBeneficiaryId,
        proofType: line.proofType,
        natureCode: line.natureCode,
        role: line.role,
        operationNumber: line.operationNumber,
      },
      lines,
      {
        excludeLineId: line.id,
        fallbackBeneficiaryId: activeBeneficiaryId,
      },
    );
  }, [activeBeneficiaryId, amountCents, date, label, line, lines, reference]);


  const isVirement = line?.proofType === 'virement_banque';
  const isCpamLine = line?.proofType === 'releve_cpam';
  const isMutuelleLine = line?.proofType === 'releve_mutuelle';
  const isInformationLine = line ? isCpamInformationLine(line) : false;
  const isDestinataireLine = line ? isCpamDestinatairePayment(line) : false;
  const bankSuggestions = useMemo(() => {
    if (!line || line.proofType !== 'virement_banque') {
      return [];
    }
    return suggestBankTransferMatches({
      line: {
        ...line,
        date: toStorageDate(date) || line.date,
        amountCents: amountCents ?? line.amountCents,
        label: label || line.label,
      },
      cares: careExpenses,
      cpamReimbursements,
      mutualReimbursements,
      bankTransfers,
      allLines: lines,
      batches,
    });
  }, [
    amountCents,
    bankTransfers,
    batches,
    careExpenses,
    cpamReimbursements,
    date,
    label,
    line,
    lines,
    mutualReimbursements,
  ]);

  const paymentReferenceMatches = useMemo(() => {
    if (!line || line.proofType !== 'paiement_soin') {
      return [];
    }
    return matchPaymentToReferenceActs({
      line: {
        proofType: line.proofType,
        date: toStorageDate(date) || line.date,
        amountCents: amountCents ?? line.amountCents,
        beneficiaryId: line.beneficiaryId ?? activeBeneficiaryId,
      },
      batches,
    });
  }, [activeBeneficiaryId, amountCents, batches, date, line]);

  const hasDuplicate = duplicates.length > 0;
  const duplicateSummary = duplicates
    .slice(0, 3)
    .map(describeDuplicateMatch)
    .join(' · ');
  const cpamIncompleteNotice = useMemo(() => {
    if (!line || line.proofType !== 'releve_cpam') {
      return undefined;
    }
    const batch = batches.find((item) => item.id === line.batchId);
    if (batch?.cpamIncompleteNotice) {
      return batch.cpamIncompleteNotice;
    }
    return assessImportedCpamBatch({
      rows: lines.filter((item) => item.batchId === line.batchId),
      paymentTotals: batch?.paymentTotals,
    }).notice;
  }, [batches, line, lines]);

  if (!line) {
    return (
      <Screen title="Validation OCR" subtitle="Ligne introuvable.">
        <PrimaryButton
          label="Retour aux preuves"
          onPress={() => router.replace('/(tabs)/preuves')}
        />
      </Screen>
    );
  }

  const currentLine = line;
  const createsCareOnValidate = shouldCreateCareOnValidate(
    currentLine.proofType,
  );
  const isCurrentVirement = currentLine.proofType === 'virement_banque';
  const lowConfidenceMessage =
    currentLine.bankClassification && currentLine.bankClassification !== 'libelle'
      ? BANK_CLASSIFICATION_LABELS[currentLine.bankClassification]
      : undefined;
  const isCurrentCpam = currentLine.proofType === 'releve_cpam';
  const isCurrentMutuelle = currentLine.proofType === 'releve_mutuelle';
  const isCurrentInformation =
    isCpamInformationLine(currentLine) || isCpamDestinatairePayment(currentLine);
  const showCpamPaymentDateField =
    isCurrentCpam && cpamPaymentDateRequired(currentLine);
  const parsedCpamPaymentDate = parseDateInput(paymentDate);
  const cpamDates = isCurrentCpam
    ? datesForCpamLine({
        line: {
          ...currentLine,
          date: toStorageDate(date) || currentLine.date,
          paymentDate:
            parsedCpamPaymentDate.status === 'ok'
              ? parsedCpamPaymentDate.iso
              : currentLine.paymentDate,
        },
        bankTransfers,
        pendingBankLines: lines,
      })
    : isCurrentVirement
      ? { bankCreditDate: toStorageDate(date) || currentLine.date }
      : {};
  const cpamCalculation = isCurrentCpam
    ? buildCpamLotCalculation({
        line: currentLine,
        allLines: lines,
        batches,
      })
    : null;
  const principalAmountLabel = cpamPrincipalAmountLabel(currentLine);
  const dateFieldLabel = isCurrentVirement
    ? 'Date du crédit bancaire (JJ/MM/AAAA)'
    : isCurrentCpam
      ? 'Date de l’acte (JJ/MM/AAAA)'
      : isCurrentMutuelle
        ? currentLine.paymentDate || paymentDate
          ? 'Date des soins (JJ/MM/AAAA)'
          : DATE_FIELD_LABEL
        : DATE_FIELD_LABEL;
  const hasMoreInBatch =
    nextPendingValidationInBatch(lines, currentLine.batchId, currentLine.id) !=
    null;

  async function confirmIncompleteIfNeeded(): Promise<boolean> {
    if (!cpamIncompleteNotice) {
      return true;
    }
    if (ackedIncompleteBatchId === currentLine.batchId) {
      return true;
    }
    const ok = await confirm({
      title: 'Relevé incomplet',
      message: `${cpamIncompleteNotice} Vous pouvez valider quand même.`,
      tone: 'edit',
      confirmLabel: 'Valider quand même',
      cancelLabel: 'Annuler',
    });
    if (ok) {
      setAckedIncompleteBatchId(currentLine.batchId);
    }
    return ok;
  }

  function showDateIssue(title: string, message: string) {
    setActionHelp({ title, message });
  }

  function readValidatedDates():
    | { ok: true; paymentDateIso?: string }
    | { ok: false } {
    const act = parseDateInput(date);
    if (act.status === 'invalid') {
      showDateIssue(
        'Date invalide',
        'La date de l’acte doit être au format JJ/MM/AAAA.',
      );
      return { ok: false };
    }
    if (!showCpamPaymentDateField) {
      return { ok: true };
    }
    const versement = parseDateInput(paymentDate);
    if (versement.status === 'empty') {
      showDateIssue(
        'Date du versement Ameli',
        'Saisissez la date du versement Ameli (JJ/MM/AAAA). Elle ne reprend pas la date de l’acte.',
      );
      return { ok: false };
    }
    if (versement.status === 'invalid') {
      showDateIssue(
        'Date invalide',
        'La date du versement Ameli doit être au format JJ/MM/AAAA.',
      );
      return { ok: false };
    }
    return { ok: true, paymentDateIso: versement.iso };
  }

  async function confirmLotPaymentDateIfNeeded(
    nextPaymentDate: string,
  ): Promise<void> {
    if (!showCpamPaymentDateField) {
      return;
    }
    if (currentLine.paymentDate === nextPaymentDate) {
      return;
    }
    const siblings = cpamLotSiblingLines(currentLine, lines);
    if (siblings.length === 0) {
      applyCpamLotPaymentDate(currentLine.id, nextPaymentDate, false);
      return;
    }
    const prompt = cpamLotPaymentDatePrompt({
      previousPaymentDate: currentLine.paymentDate,
      nextPaymentDate,
      siblingCount: siblings.length,
    });
    const applyToLot = await confirm({
      title: prompt.title,
      message: prompt.message,
      tone: 'edit',
      confirmLabel: 'Appliquer au lot',
      cancelLabel: 'Cette ligne seulement',
    });
    applyCpamLotPaymentDate(currentLine.id, nextPaymentDate, applyToLot);
  }

  function saveAndContinue(mode: ValidationContinueMode) {
    const dates = readValidatedDates();
    if (!dates.ok) {
      return;
    }
    const patch = {
      date: toStorageDate(date) || undefined,
      paymentDate: isCurrentMutuelle
        ? toStorageDate(paymentDate) || undefined
        : dates.paymentDateIso ?? currentLine.paymentDate,
      amountCents,
      label: label || undefined,
      reference: reference || undefined,
    };

    void confirmIncompleteIfNeeded().then((allowed) => {
      if (!allowed) {
        return;
      }
      continueSaveAndContinue(mode, patch, dates.paymentDateIso);
    });
  }

  function continueSaveAndContinue(
    mode: ValidationContinueMode,
    patch: {
      date?: string;
      paymentDate?: string;
      amountCents?: number;
      label?: string;
      reference?: string;
    },
    nextPaymentDate?: string,
  ) {
    const runValidation = () => {
      // Capture synchrone : évite toute course avec un re-render / vocabulaire tags.
      const categoryAtSave = category;
      const tagIdsAtSave = [...tagIds];
      const tagLabelsAtSave = [...selectedTagLabels];

      const persist = () => {
        if (mode === 'create_care') {
          // Paiement : Valider crée directement le soin (catégorie + tags inclus).
          confirmValidationAndCreateCare(currentLine.id, patch, {
            category: categoryAtSave,
            tagIds: tagIdsAtSave,
            tagLabels: tagLabelsAtSave,
          });
          continueBatchOrPreuves(lines, currentLine.batchId, currentLine.id);
          return;
        }

        // Patch + purge rawText en une seule mise à jour (minimisation).
        confirmLineValidation(currentLine.id, patch);
        if (mode === 'link_existing') {
          router.replace({
            pathname: '/preuves/lier',
            params: {
              lineId: currentLine.id,
              // Nom dédié : évite collisions / pertes de param `category` sur le web.
              careCategory: categoryAtSave,
              category: categoryAtSave,
              tags: tagLabelsAtSave.join('|'),
              tagIds: tagIdsAtSave.join('|'),
            },
          });
          return;
        }
        // Sans lier : enchaîne la prochaine ligne du lot, pas un saut aux résultats.
        continueBatchOrPreuves(lines, currentLine.batchId, currentLine.id);
      };

      if (nextPaymentDate) {
        void confirmLotPaymentDateIfNeeded(nextPaymentDate).then(persist);
        return;
      }
      persist();
    };

    if (hasDuplicate) {
      void confirm({
        title: 'Doublon détecté — conserver quand même ?',
        message: `Même type, même date, même montant et même intitulé qu’une autre preuve de ce bénéficiaire (${duplicates.length}) : ${duplicateSummary}. La validation n’est pas bloquée : vous pouvez conserver cette ligne volontairement.`,
        tone: 'edit',
        confirmLabel: 'Conserver quand même',
        cancelLabel: 'Annuler',
      }).then((ok) => {
        if (ok) {
          runValidation();
        }
      });
      return;
    }

    const confirmCopy =
      mode === 'create_care'
        ? {
            title: 'Valider et créer le soin ?',
            message: hasMoreInBatch
              ? 'Enregistre date, montant, intitulé, catégorie et tags (texte source effacé), crée le soin de référence, puis enchaîne la ligne suivante du lot.'
              : 'Enregistre date, montant, intitulé, catégorie et tags (texte source effacé) et crée directement le soin de référence.',
          }
        : mode === 'link_existing'
          ? {
              title: 'Valider et rattacher à un soin existant ?',
              message:
                'Enregistre date, montant et intitulé (le texte source est effacé), puis ouvre l’écran pour choisir un soin déjà créé.',
            }
          : {
              title: 'Valider sans rattacher ?',
              message: hasMoreInBatch
                ? 'Enregistre date, montant et intitulé (le texte source est effacé), place la ligne dans « à classer », puis enchaîne la ligne suivante du même lot.'
                : 'Enregistre date, montant et intitulé (le texte source est effacé) et place la ligne dans la file « à classer ». Vous pourrez la rattacher à un soin plus tard depuis Preuves.',
            };

    void confirm({
      title: confirmCopy.title,
      message: confirmCopy.message,
      tone: 'primary',
      confirmLabel: 'Valider',
    }).then((ok) => {
      if (!ok) {
        return;
      }
      runValidation();
    });
  }

  function applyBankSuggestion(suggestion: BankTransferSuggestion) {
    if (suggestion.confirmable === false || suggestion.kind === 'cpam_ecart') {
      return;
    }
    const patch = {
      date: toStorageDate(date) || undefined,
      amountCents,
      label:
        suggestion.suggestedLabel ||
        label ||
        undefined,
      reference: undefined,
    };
    if (suggestion.suggestedSource === 'mutuelle' && patch.label) {
      if (!/mutuel/i.test(patch.label)) {
        patch.label = `${patch.label} · mutuelle`;
      }
    }
    confirmLineValidation(currentLine.id, patch);

    const reimbursementIds =
      suggestion.reimbursementIds.length > 0
        ? suggestion.reimbursementIds
        : cpamReimbursements
            .filter((item) => suggestion.careIds.includes(item.careExpenseId))
            .map((item) => item.id);

    if (reimbursementIds.length > 1) {
      linkBankTransferToCpamReimbursements(currentLine.id, reimbursementIds);
      continueBatchOrPreuves(lines, currentLine.batchId, currentLine.id);
      return;
    }
    if (suggestion.careIds.length >= 1) {
      linkLineToCare(currentLine.id, suggestion.careIds[0]);
      continueBatchOrPreuves(lines, currentLine.batchId, currentLine.id);
      return;
    }
    continueBatchOrPreuves(lines, currentLine.batchId, currentLine.id);
  }

  function askUseReferenceAct(match: PaymentReferenceMatch) {
    void confirm({
      title: 'Associer cet acte CPAM ?',
      message: `${match.title}\n${match.detail}\n\nReprend la date de l’acte${
        match.act.reference ? ' et sa référence CPAM' : ''
      } dans le formulaire. Le règlement CPAM au praticien n’est pas un virement reçu.`,
      tone: 'primary',
      confirmLabel: 'Associer',
      cancelLabel: 'Annuler',
    }).then((ok) => {
      if (!ok) {
        return;
      }
      setDate(toInputDate(match.act.date));
      if (match.act.reference) {
        setReference(match.act.reference);
      }
    });
  }

  function askConfirmBankSuggestion(suggestion: BankTransferSuggestion) {
    if (suggestion.confirmable === false || suggestion.kind === 'cpam_ecart') {
      return;
    }
    void confirm({
      title: 'Confirmer cette suggestion ?',
      message: `${suggestion.title}\n${suggestion.detail}\n\nLe rattachement n’est appliqué qu’après votre validation. Un virement peut regrouper plusieurs actes.`,
      tone: 'primary',
      confirmLabel: 'Confirmer',
      cancelLabel: 'Annuler',
    }).then((ok) => {
      if (ok) {
        applyBankSuggestion(suggestion);
      }
    });
  }

  function askIgnoreDuplicate() {
    void confirm({
      title: 'Ignorer ce doublon ?',
      message: hasMoreInBatch
        ? 'La ligne sera écartée (statut ignorée). Les preuves déjà enregistrées ne sont pas modifiées. La validation enchaînera sur la ligne suivante du lot.'
        : 'La ligne sera écartée de la file (statut ignorée). Les preuves déjà enregistrées ne sont pas modifiées. Vous pourrez toujours importer à nouveau plus tard.',
      tone: 'danger',
      confirmLabel: 'Ignorer le doublon',
      cancelLabel: 'Annuler',
    }).then((ok) => {
      if (!ok) {
        return;
      }
      ignoreLine(currentLine.id);
      continueBatchOrPreuves(lines, currentLine.batchId, currentLine.id);
    });
  }

  /** Retire la ligne du flux sans la conserver comme opération / preuve. */
  function askDiscardLine() {
    void confirm({
      title: 'Ignorer cette ligne ?',
      message: hasMoreInBatch
        ? 'La ligne sera retirée du lot sans être enregistrée comme opération. Aucune preuve ni soin ne sera créé. La validation enchaînera sur la ligne suivante du lot.'
        : 'La ligne sera retirée du flux sans être enregistrée comme opération. Aucune preuve ni soin ne sera créé. Retour à Preuves ensuite.',
      tone: 'danger',
      confirmLabel: 'Ignorer',
      cancelLabel: 'Annuler',
    }).then((ok) => {
      if (!ok) {
        return;
      }
      const batchId = currentLine.batchId;
      const excludedId = currentLine.id;
      deleteLine(excludedId);
      continueBatchOrPreuves(lines, batchId, excludedId);
    });
  }

  /** Abandonne tout le lot d’import (toutes les lignes + batch). */
  function askCancelImport() {
    const batchLineCount = lineIdsInBatch(lines, currentLine.batchId).length;
    const fileHint =
      batches
        .find((item) => item.id === currentLine.batchId)
        ?.sourceFileNames?.filter(Boolean)
        .join(', ') || 'ce fichier';
    void confirm({
      title: 'Annuler l’import ?',
      message: `Supprime les ${batchLineCount} ligne(s) du lot « ${fileHint} », y compris les lignes pour information déjà enregistrées et les lignes déjà traitées, et efface le batch. Aucune demi-ligne fantôme ne reste. Les soins déjà créés hors de ce flux ne sont pas touchés.`,
      tone: 'danger',
      confirmLabel: 'Annuler l’import',
      cancelLabel: 'Continuer la validation',
    }).then((ok) => {
      if (!ok) {
        return;
      }
      cancelImportBatch(currentLine.batchId);
      router.replace('/(tabs)/preuves');
    });
  }

  const sourceLabel =
    currentLine.ocrSource === 'excel'
      ? 'Excel'
      : currentLine.ocrSource === 'pdf'
        ? 'PDF'
        : currentLine.ocrSource === 'fallback'
          ? 'OCR'
          : currentLine.ocrSource === 'manual'
            ? 'saisie'
            : 'native';

  const lotLabel =
    progress && progress.total > 1
      ? ` · lot ${progress.current}/${progress.total}`
      : '';

  return (
    <Screen
      title="Valider l'extraction"
      subtitle={
        createsCareOnValidate
          ? 'Corrigez les infos et la catégorie, puis Valider pour créer le soin.'
          : isVirement
            ? 'Virement reçu : vérifiez date, montant et intitulé, puis confirmez une suggestion.'
            : isInformationLine || isDestinataireLine
              ? 'Ligne pour information : enregistrez-la sans la traiter comme un remboursement reçu.'
              : isCpamLine
                ? 'Vérifiez la date de l’acte, la date du versement Ameli, le montant versé et le détail du calcul, puis validez.'
                : isMutuelleLine
                  ? 'Vérifiez la date des soins, la date du virement, le montant et l’intitulé, puis validez.'
                  : 'Corrigez date, montant et intitulé, puis validez.'
      }
    >
      {partialImportMessage ? (
        <NoticeBanner
          tone="warning"
          title="Import partiel"
          message={partialImportMessage}
        />
      ) : null}

      {importNoticeText ? (
        <NoticeBanner tone="info" title="Tri de l’import" message={importNoticeText} />
      ) : null}

      {lowConfidenceMessage ? (
        <NoticeBanner
          tone="warning"
          title="Confiance basse"
          message={lowConfidenceMessage}
        />
      ) : null}

      {hasDuplicate ? (
        <NoticeBanner
          tone="warning"
          title={`Doublon (${duplicates.length})`}
          message={`${duplicateSummary}. Ignorez, conservez, ou écartez.`}
        />
      ) : null}

      {cpamIncompleteNotice ? (
        <NoticeBanner
          tone="warning"
          title="Relevé incomplet"
          message={cpamIncompleteNotice}
        />
      ) : null}

      <View style={styles.metaBox}>
        <Text style={styles.metaTitle}>
          {PROOF_TYPE_LABELS[currentLine.proofType]}
          {hasDuplicate ? ' · Doublon' : ''}
        </Text>
        <Text style={styles.metaText}>
          {formatDisplayDate(date || currentLine.date)}
          {isCurrentMutuelle && (paymentDate || currentLine.paymentDate)
            ? ` · virement ${formatDisplayDate(paymentDate || currentLine.paymentDate)}`
            : ''}
          {showCpamPaymentDateField && parsedCpamPaymentDate.status === 'ok'
            ? ` · versement ${formatDisplayDate(parsedCpamPaymentDate.iso)}`
            : ''}
          {' · '}
          {sourceLabel}
          {` · ${Math.round(currentLine.confidence * 100)}%`}
          {lotLabel}
          {principalAmountLabel ? ` · ${principalAmountLabel}` : ''}
        </Text>
        {formatReferenceMeta(currentLine.reference, currentLine.natureCode) ? (
          <Text style={styles.metaText}>
            {formatReferenceMeta(currentLine.reference, currentLine.natureCode)}
          </Text>
        ) : null}
      </View>

      {isCurrentCpam || isCurrentVirement ? (
        <CpamDatesBlock dates={cpamDates} />
      ) : null}

      {isCurrentMutuelle && currentLine.paymentDate ? (
        <View style={styles.metaBox}>
          {currentLine.date ? (
            <Text style={styles.metaText}>
              Date des soins · {formatDisplayDate(currentLine.date)}
            </Text>
          ) : null}
          <Text style={styles.metaText}>
            Date du virement · {formatDisplayDate(currentLine.paymentDate)}
          </Text>
        </View>
      ) : null}

      {isCurrentInformation ? (
        <NoticeBanner
          tone="info"
          title="Pour information"
          message="Cette ligne explique un acte déjà réglé, une retenue constatée, ou un règlement au professionnel. Elle ne se valide pas comme un remboursement reçu, et elle ne devient pas un virement."
        />
      ) : null}

      {cpamCalculation ? (
        <CpamCalculationAccordion calculation={cpamCalculation} />
      ) : null}

      {isMissingExtractedAmount(amountCents) &&
      cpamPrincipalAmountLabel(currentLine) == null ? (
        <NoticeBanner
          tone="warning"
          title="Montant manquant"
          message={
            currentLine.proofType === 'paiement_soin'
              ? 'Saisissez le montant payé, sinon le soin restera non renseigné.'
              : 'Saisissez le montant si vous le connaissez.'
          }
        />
      ) : null}

      {showCpamPaymentDateField && parsedCpamPaymentDate.status === 'empty' ? (
        <NoticeBanner
          tone="warning"
          title="Date du versement Ameli manquante"
          message="Saisissez la date du versement Ameli. Elle ne reprend pas la date de l’acte."
        />
      ) : null}

      <FieldEditor
        label={dateFieldLabel}
        value={date}
        onChangeText={setDate}
        placeholder="JJ/MM/AAAA"
      />
      {showCpamPaymentDateField ? (
        <FieldEditor
          label={CPAM_PAYMENT_DATE_FIELD_LABEL}
          value={paymentDate}
          onChangeText={setPaymentDate}
          placeholder="JJ/MM/AAAA"
        />
      ) : null}
      {isCurrentMutuelle ? (
        <FieldEditor
          label="Date du virement (JJ/MM/AAAA)"
          value={paymentDate}
          onChangeText={setPaymentDate}
          placeholder="JJ/MM/AAAA"
        />
      ) : null}
      <FieldEditor
        label="Montant (€)"
        value={amount}
        onChangeText={setAmount}
        keyboardType={
          currentLine.proofType === 'releve_cpam' ? 'default' : 'decimal-pad'
        }
        placeholder="Saisir le montant"
      />
      <FieldEditor label="Intitulé" value={label} onChangeText={setLabel} />
      <PaymentReferenceHint
        matches={paymentReferenceMatches}
        onUse={askUseReferenceAct}
      />
      {isCurrentVirement ? (
        <BankTransferSuggestionList
          suggestions={bankSuggestions}
          onConfirm={askConfirmBankSuggestion}
          allLines={lines}
          batches={batches}
          bankCreditDate={toStorageDate(date) || currentLine.date}
        />
      ) : (
        <>
          <ChoiceChips
            label="Catégorie du soin"
            value={category}
            onChange={setCategory}
            options={CARE_EXPENSE_CATEGORY_OPTIONS}
          />
          <TagPicker
            vocabulary={tagVocabulary}
            selectedIds={tagIds}
            onChange={setTagIds}
            onEnsureTag={ensureTag}
            softSuggestions={softTagSuggestions}
          />
          <FieldEditor
            label="Réf liquidation CPAM (rapprochement)"
            value={reference}
            onChangeText={setReference}
            placeholder="Saisir la réf CPAM"
          />
          {currentLine.natureCode ? (
            <Text style={styles.natureHint}>
              Code nature : {currentLine.natureCode}
            </Text>
          ) : null}
        </>
      )}

      {currentLine.rawText ? (
        <View style={styles.rawBox}>
          <Text style={styles.rawLabel}>Texte source (non conservé)</Text>
          <Text style={styles.rawText}>{currentLine.rawText}</Text>
        </View>
      ) : null}

      {hasDuplicate ? (
        <PrimaryButton
          label="Ignorer ce doublon"
          variant="danger"
          onPress={askIgnoreDuplicate}
        />
      ) : null}

      {isCurrentInformation ? (
        <ActionWithHelp
          hint="Enregistre la ligne pour information, sans remboursement reçu."
          infoAccessibilityLabel="Aide : enregistrer pour information"
          onInfoPress={() =>
            setActionHelp({
              title: 'Enregistrer pour information',
              message:
                'La ligne est conservée comme information (texte source effacé). Elle ne crée ni remboursement reçu ni virement.',
            })
          }
        >
          <PrimaryButton
            label="Enregistrer pour information"
            onPress={() => {
              void confirmIncompleteIfNeeded().then((allowed) => {
                if (!allowed) {
                  return;
                }
                void confirm({
                  title: 'Enregistrer pour information ?',
                  message:
                    'Cette ligne n’est pas un remboursement versé à l’assuré. Elle sera conservée pour information, sans rattachement silencieux et sans virement reçu.',
                  tone: 'primary',
                  confirmLabel: 'Enregistrer',
                }).then((ok) => {
                  if (!ok) {
                    return;
                  }
                  confirmLineValidation(currentLine.id, {
                    date: toStorageDate(date) || undefined,
                    amountCents,
                    label: label || undefined,
                    reference: reference || undefined,
                    validationStatus: 'classee',
                  });
                  continueBatchOrPreuves(lines, currentLine.batchId, currentLine.id);
                });
              });
            }}
          />
        </ActionWithHelp>
      ) : createsCareOnValidate ? (
        <>
          <ActionWithHelp
            hint="Crée directement le soin de référence (date, montant, intitulé, catégorie, tags)."
            infoAccessibilityLabel="Aide : valider et créer le soin"
            onInfoPress={() =>
              setActionHelp({
                title: hasDuplicate
                  ? 'Conserver et créer le soin'
                  : 'Valider et créer le soin',
                message: hasDuplicate
                  ? 'Confirme le doublon, enregistre les champs (texte source effacé) et crée le soin de référence. Chemin par défaut pour une dépense engagée.'
                  : hasMoreInBatch
                    ? 'Enregistre date, montant, intitulé, catégorie et tags, crée le soin, puis enchaîne la ligne suivante du lot. Plus besoin de passer par « rattacher ».'
                    : 'Enregistre date, montant, intitulé, catégorie et tags et crée directement le soin de référence. Plus besoin de passer par « rattacher ».',
              })
            }
          >
            <PrimaryButton
              label={
                hasDuplicate
                  ? 'Conserver et créer le soin'
                  : 'Valider'
              }
              onPress={() => saveAndContinue('create_care')}
            />
          </ActionWithHelp>

          <ActionWithHelp
            hint="Option secondaire : lier à un soin déjà existant."
            infoAccessibilityLabel="Aide : rattacher à un soin existant"
            onInfoPress={() =>
              setActionHelp({
                title: hasDuplicate
                  ? 'Conserver et rattacher à un soin existant'
                  : 'Rattacher à un soin existant',
                message:
                  'Enregistre la ligne puis ouvre la liste des soins déjà créés pour en choisir un. Utile seulement si le paiement complète un soin déjà saisi — ce n’est pas le chemin par défaut.',
              })
            }
          >
            <PrimaryButton
              label={
                hasDuplicate
                  ? 'Conserver et rattacher à un soin existant'
                  : 'Rattacher à un soin existant'
              }
              variant="secondary"
              onPress={() => saveAndContinue('link_existing')}
            />
          </ActionWithHelp>
        </>
      ) : (
        <>
          <ActionWithHelp
            hint="Enregistre puis ouvre le rattachement à un soin."
            infoAccessibilityLabel="Aide : valider et rattacher"
            onInfoPress={() =>
              setActionHelp({
                title: hasDuplicate
                  ? 'Conserver et rattacher à un soin'
                  : 'Valider et rattacher à un soin',
                message: hasDuplicate
                  ? 'Confirme le doublon, enregistre date / montant / intitulé (texte source effacé), puis ouvre l’écran pour lier cette ligne à un soin existant ou en créer un.'
                  : 'Enregistre date, montant et intitulé (le texte source est effacé), puis ouvre l’écran pour rattacher cette ligne à un soin existant ou en créer un.',
              })
            }
          >
            <PrimaryButton
              label={
                hasDuplicate
                  ? 'Conserver et rattacher à un soin'
                  : 'Valider et rattacher à un soin'
              }
              onPress={() => saveAndContinue('link_existing')}
            />
          </ActionWithHelp>

          <ActionWithHelp
            hint="Enregistre et place la ligne dans « à classer »."
            infoAccessibilityLabel="Aide : valider sans rattacher"
            onInfoPress={() =>
              setActionHelp({
                title: hasDuplicate
                  ? 'Conserver sans rattacher'
                  : 'Valider sans rattacher',
                message: hasDuplicate
                  ? hasMoreInBatch
                    ? 'Confirme le doublon, place la ligne « à classer », puis enchaîne la ligne suivante du lot. Vous pourrez la rattacher plus tard depuis Preuves.'
                    : 'Confirme le doublon et place la ligne dans la file « à classer » pour la rattacher plus tard depuis Preuves.'
                  : hasMoreInBatch
                    ? 'Enregistre date, montant et intitulé (texte source effacé), place la ligne « à classer », puis enchaîne automatiquement la ligne suivante du même lot.'
                    : 'Enregistre date, montant et intitulé (texte source effacé) et place la ligne dans « à classer ». Vous pourrez la rattacher plus tard depuis Preuves.',
              })
            }
          >
            <PrimaryButton
              label={
                hasDuplicate
                  ? 'Conserver sans rattacher'
                  : 'Valider sans rattacher'
              }
              variant="secondary"
              onPress={() => saveAndContinue('classify_only')}
            />
          </ActionWithHelp>
        </>
      )}

      <ActionWithHelp
        hint="Retire seulement cette ligne, sans l’enregistrer."
        infoAccessibilityLabel="Aide : ignorer cette ligne"
        onInfoPress={() =>
          setActionHelp({
            title: 'Ignorer cette ligne',
            message: hasMoreInBatch
              ? 'Retire cette ligne du lot sans créer de preuve ni de soin, puis enchaîne la ligne suivante. Le reste du lot continue.'
              : 'Retire cette ligne du flux sans créer de preuve ni de soin. Retour à Preuves ensuite. Pour abandonner tout le fichier, utilisez « Annuler l’import ».',
          })
        }
      >
        <PrimaryButton
          label="Ignorer cette ligne"
          variant="danger"
          onPress={askDiscardLine}
        />
      </ActionWithHelp>

      <ActionWithHelp hint="Abandonne tout le lot du fichier importé.">
        <PrimaryButton
          label="Annuler l’import"
          variant="danger"
          onPress={askCancelImport}
        />
      </ActionWithHelp>

      <InfoModal
        visible={actionHelp != null}
        title={actionHelp?.title ?? ''}
        message={actionHelp?.message ?? ''}
        onDismiss={() => setActionHelp(null)}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  metaBox: {
    backgroundColor: colors.accentSoft,
    borderRadius: 14,
    padding: 14,
    gap: 4,
  },
  metaTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.accent,
  },
  metaText: {
    fontSize: 13,
    color: colors.textMuted,
  },
  natureHint: {
    fontSize: 12,
    lineHeight: 17,
    color: colors.textMuted,
    marginTop: -4,
  },
  rawBox: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    padding: 14,
    gap: 6,
  },
  rawLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textMuted,
  },
  rawText: {
    fontSize: 13,
    lineHeight: 19,
    color: colors.text,
  },
});
