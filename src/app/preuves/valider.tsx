import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { ActionWithHelp } from '@/components/ui/ActionWithHelp';
import { BankTransferSuggestionList } from '@/components/preuves/BankTransferSuggestionList';
import { CpamCalculationAccordion } from '@/components/preuves/CpamCalculationAccordion';
import { PaymentReferenceHint } from '@/components/preuves/PaymentReferenceHint';
import { RetenueMatchCard } from '@/components/preuves/RetenueMatchCard';
import {
  ValidationFieldNotices,
  ValidationInformationNotice,
  ValidationNotices,
} from '@/components/preuves/ValidationNotices';
import {
  ValidationLineHeader,
  ValidationRawText,
} from '@/components/preuves/ValidationLineHeader';
import { ChoiceChips } from '@/components/ui/ChoiceChips';
import { FieldEditor } from '@/components/ui/FieldEditor';
import { InfoModal } from '@/components/ui/InfoModal';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { Screen } from '@/components/ui/Screen';
import { TagPicker } from '@/components/soins/TagPicker';
import {
  CPAM_PAYMENT_DATE_FIELD_LABEL,
  cpamLotPaymentDatePrompt,
  cpamLotSiblingLines,
  parseDateInput,
} from '@/domain/cpam/cpamPaymentDate';
import type { BankTransferSuggestion } from '@/domain/rapprochement/matchBankTransfer';
import type { PaymentReferenceMatch } from '@/domain/rapprochement/matchPaymentReference';
import type { QueuePriorityContext } from '@/domain/preuves/queuePriority';
import {
  lineIdsInBatch,
  nextPendingValidationInBatch,
} from '@/domain/preuves/validationQueue';
import { nextRouteAfterLink } from '@/domain/preuves/linkBatchNavigation';
import { useValiderExtraction } from '@/hooks/useValiderExtraction';
import { useConfirm } from '@/state/ConfirmDialog';
import { colors } from '@/theme/colors';
import type { CareExpense } from '@/types/remboursement';
import { formatDisplayDate, toInputDate, toStorageDate } from '@/utils/date';
import { centsToEuroLabel } from '@/utils/money';

type ValidationContinueMode =
  | 'create_care'
  | 'link_existing'
  | 'classify_only';

/** Après une ligne du lot : enchaîne la prochaine prioritaire à valider, sinon retour Preuves. */
function continueBatchOrPreuves(
  batchId: string,
  excludeLineId: string,
  queueContext: QueuePriorityContext,
) {
  const next = nextPendingValidationInBatch(
    queueContext.allLines,
    batchId,
    excludeLineId,
    queueContext,
  );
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
  const model = useValiderExtraction({ lineId, importFailures, importNotice });
  const {
    lines,
    batches,
    confirmLineValidation,
    applyCpamLotPaymentDate,
    confirmValidationAndCreateCare,
    ignoreLine,
    deleteLine,
    cancelImportBatch,
    ensureTag,
    cpamReimbursements,
    linkLineToCare,
    confirmValidationAndLinkToCare,
    linkBankTransferToCpamReimbursements,
    getLatestQueueContext,
  } = model.store;
  const confirm = useConfirm();
  const [actionHelp, setActionHelp] = useState<{
    title: string;
    message: string;
  } | null>(null);
  const [ackedIncompleteBatchId, setAckedIncompleteBatchId] = useState<
    string | null
  >(null);

  if (!model.line) {
    return (
      <Screen title="Validation OCR" subtitle="Ligne introuvable.">
        <PrimaryButton
          label="Retour aux preuves"
          onPress={() => router.replace('/(tabs)/preuves')}
        />
      </Screen>
    );
  }

  const currentLine = model.line;
  const {
    hasDuplicate,
    duplicates,
    duplicateSummary,
    hasMoreInBatch,
  } = model;
  const isCurrentMutuelle = model.isMutuelleLine;
  const isCurrentVirement = model.isVirement;
  const showCpamPaymentDateField = model.showCpamPaymentDateField;
  const amountCents = model.amountCents;
  const date = model.date;
  const paymentDate = model.paymentDate;
  const label = model.label;
  const reference = model.reference;
  const category = model.category;
  const tagIds = model.tagIds;
  const selectedTagLabels = model.selectedTagLabels;
  const cpamIncompleteNotice = model.cpamIncompleteNotice;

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
          continueBatchOrPreuves(
            currentLine.batchId,
            currentLine.id,
            getLatestQueueContext(),
          );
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
        // Sans lier : enchaîne la prochaine ligne prioritaire du lot.
        continueBatchOrPreuves(
          currentLine.batchId,
          currentLine.id,
          getLatestQueueContext(),
        );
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
      continueBatchOrPreuves(
        currentLine.batchId,
        currentLine.id,
        getLatestQueueContext(),
      );
      return;
    }
    if (suggestion.careIds.length >= 1) {
      linkLineToCare(currentLine.id, suggestion.careIds[0]);
      continueBatchOrPreuves(
        currentLine.batchId,
        currentLine.id,
        getLatestQueueContext(),
      );
      return;
    }
    continueBatchOrPreuves(
      currentLine.batchId,
      currentLine.id,
      getLatestQueueContext(),
    );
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
      model.setDate(toInputDate(match.act.date));
      if (match.act.reference) {
        model.setReference(match.act.reference);
      }
    });
  }

  function askConfirmRetenueLink(care: CareExpense) {
    const dates = readValidatedDates();
    if (!dates.ok) {
      return;
    }
    const patch = {
      date:
        toStorageDate(date) ||
        model.retenueMatch?.keys.actDate ||
        undefined,
      paymentDate: dates.paymentDateIso ?? currentLine.paymentDate,
      amountCents,
      label: label || undefined,
      reference: reference || undefined,
    };
    const existingCpam = cpamReimbursements.find(
      (item) => item.careExpenseId === care.id,
    );
    const previewNet = model.retenueNetPreviewByCareId[care.id];
    const netText =
      previewNet != null
        ? existingCpam
          ? ` Le montant CPAM du soin passera de ${centsToEuroLabel(existingCpam.amountCents)} à ${centsToEuroLabel(previewNet)} net.`
          : ` Le montant CPAM du soin deviendra ${centsToEuroLabel(previewNet)} net.`
        : '';
    const siblingText =
      model.retenueUnlinkedSiblings.length > 0
        ? ` Les ${model.retenueUnlinkedSiblings.length + 1} lignes de la même référence seront rattachées ensemble.`
        : '';
    const dupText = hasDuplicate
      ? ` Attention : un doublon est signalé (${duplicateSummary}).`
      : '';

    void confirmIncompleteIfNeeded().then((allowed) => {
      if (!allowed) {
        return;
      }
      void confirm({
        title: 'Valider et rattacher cette retenue ?',
        message: `${formatDisplayDate(care.careDate)} · ${care.label}.${siblingText}${netText}${dupText}\n\nLe texte source est effacé et le lien n’est appliqué qu’après votre confirmation.`,
        tone: 'primary',
        confirmLabel: 'Confirmer le lien',
        cancelLabel: 'Annuler',
      }).then((ok) => {
        if (!ok) {
          return;
        }
        const finalize = () => {
          const linkedIds = confirmValidationAndLinkToCare(
            currentLine.id,
            care.id,
            patch,
          );
          const latestContext = getLatestQueueContext();
          const route = nextRouteAfterLink(
            latestContext.allLines,
            currentLine.batchId,
            linkedIds.length > 0 ? linkedIds : [currentLine.id],
            latestContext,
          );
          if (route.pathname === '/preuves/valider') {
            router.replace(route);
          } else {
            router.replace(route.pathname);
          }
        };
        if (dates.paymentDateIso) {
          void confirmLotPaymentDateIfNeeded(dates.paymentDateIso).then(finalize);
          return;
        }
        finalize();
      });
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
      continueBatchOrPreuves(
        currentLine.batchId,
        currentLine.id,
        getLatestQueueContext(),
      );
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
      continueBatchOrPreuves(batchId, excludedId, getLatestQueueContext());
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

  return (
    <Screen title="Valider l'extraction" subtitle={model.subtitle}>
      <ValidationNotices
        partialImportMessage={model.partialImportMessage}
        importNoticeText={model.importNoticeText}
        lowConfidenceMessage={model.lowConfidenceMessage}
        duplicateCount={duplicates.length}
        duplicateSummary={duplicateSummary}
        cpamIncompleteNotice={cpamIncompleteNotice}
      />

      <ValidationLineHeader
        proofType={currentLine.proofType}
        hasDuplicate={hasDuplicate}
        date={date}
        fallbackDate={currentLine.date}
        isMutuelle={isCurrentMutuelle}
        paymentDate={paymentDate}
        storedPaymentDate={currentLine.paymentDate}
        showCpamPaymentDate={showCpamPaymentDateField}
        parsedCpamPaymentIso={
          model.parsedCpamPaymentDate.status === 'ok'
            ? model.parsedCpamPaymentDate.iso
            : undefined
        }
        sourceLabel={model.sourceLabel}
        confidence={currentLine.confidence}
        lotLabel={model.lotLabel}
        principalAmountLabel={model.principalAmountLabel}
        reference={currentLine.reference}
        natureCode={currentLine.natureCode}
        showCpamOrBankDates={model.isCpamLine || isCurrentVirement}
        cpamDates={model.cpamDates}
        storedActDate={currentLine.date}
        priority={model.linePriority}
      />

      <ValidationInformationNotice visible={model.isCurrentInformation} />

      {model.retenueMatch ? (
        <RetenueMatchCard
          match={model.retenueMatch}
          tagVocabulary={model.tagVocabulary}
          cpamReimbursements={cpamReimbursements}
          mutualReimbursements={model.mutualReimbursements}
          netPreviewByCareId={model.retenueNetPreviewByCareId}
          uniqueActionLabel="Valider et rattacher à ce soin"
          onSelectCare={askConfirmRetenueLink}
        />
      ) : null}

      {model.cpamCalculation ? (
        <CpamCalculationAccordion calculation={model.cpamCalculation} />
      ) : null}

      <ValidationFieldNotices
        missingAmount={model.missingAmount}
        missingAmountIsPayment={currentLine.proofType === 'paiement_soin'}
        missingCpamPaymentDate={model.missingCpamPaymentDate}
      />

      <FieldEditor
        label={model.dateFieldLabel}
        value={date}
        onChangeText={model.setDate}
        placeholder="JJ/MM/AAAA"
      />
      {showCpamPaymentDateField ? (
        <FieldEditor
          label={CPAM_PAYMENT_DATE_FIELD_LABEL}
          value={paymentDate}
          onChangeText={model.setPaymentDate}
          placeholder="JJ/MM/AAAA"
        />
      ) : null}
      {isCurrentMutuelle ? (
        <FieldEditor
          label="Date du virement (JJ/MM/AAAA)"
          value={paymentDate}
          onChangeText={model.setPaymentDate}
          placeholder="JJ/MM/AAAA"
        />
      ) : null}
      <FieldEditor
        label="Montant (€)"
        value={model.amount}
        onChangeText={model.setAmount}
        keyboardType={
          currentLine.proofType === 'releve_cpam' ? 'default' : 'decimal-pad'
        }
        placeholder="Saisir le montant"
      />
      <FieldEditor label="Intitulé" value={label} onChangeText={model.setLabel} />
      <PaymentReferenceHint
        matches={model.paymentReferenceMatches}
        onUse={askUseReferenceAct}
      />
      {isCurrentVirement ? (
        <BankTransferSuggestionList
          suggestions={model.bankSuggestions}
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
            onChange={model.setCategory}
            options={model.categoryOptions}
          />
          <TagPicker
            vocabulary={model.tagVocabulary}
            selectedIds={tagIds}
            onChange={model.setTagIds}
            onEnsureTag={ensureTag}
            softSuggestions={model.softTagSuggestions}
          />
          <FieldEditor
            label="Réf liquidation CPAM (rapprochement)"
            value={reference}
            onChangeText={model.setReference}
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
        <ValidationRawText rawText={currentLine.rawText} />
      ) : null}

      {hasDuplicate ? (
        <PrimaryButton
          label="Ignorer ce doublon"
          variant="danger"
          onPress={askIgnoreDuplicate}
        />
      ) : null}

      {model.isCurrentInformation ? (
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
                  continueBatchOrPreuves(
                    currentLine.batchId,
                    currentLine.id,
                    getLatestQueueContext(),
                  );
                });
              });
            }}
          />
        </ActionWithHelp>
      ) : model.createsCareOnValidate ? (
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
  natureHint: {
    fontSize: 12,
    lineHeight: 17,
    color: colors.textMuted,
    marginTop: -4,
  },
});
