import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { ActiveBeneficiaryPicker } from '@/components/beneficiaire/ActiveBeneficiaryPicker';
import { ChoiceChips } from '@/components/ui/ChoiceChips';
import { FieldEditor } from '@/components/ui/FieldEditor';
import { InfoModal } from '@/components/ui/InfoModal';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { Screen } from '@/components/ui/Screen';
import { beneficiaryDisplayName } from '@/domain/beneficiaire/beneficiary';
import { CARE_EXPENSE_CATEGORY_OPTIONS } from '@/domain/soin/careExpenseCategory';
import { CPAM_PAYMENT_DATE_FIELD_LABEL } from '@/domain/cpam/cpamPaymentDate';
import { describeDuplicateMatch } from '@/domain/preuves/duplicateProof';
import {
  EMPTY_MANUAL_ENTRY_FORM,
  findManualEntryDuplicates,
  parseManualEntry,
  type ManualEntryForm,
} from '@/domain/preuves/manualEntry';
import { firstSearchParam } from '@/utils/searchParam';
import { useConfirm } from '@/state/ConfirmDialog';
import { useProofStore } from '@/state/ProofStore';
import { colors } from '@/theme/colors';
import { PROOF_TYPE_LABELS, type ProofType } from '@/types/preuve';
import type { CareExpenseCategory } from '@/types/remboursement';
import { DATE_FIELD_LABEL } from '@/utils/date';

const PROOF_TYPES: ProofType[] = [
  'paiement_soin',
  'releve_cpam',
  'releve_mutuelle',
  'virement_banque',
];

function parseProofType(raw: string | string[] | undefined): ProofType {
  const value = firstSearchParam(raw);
  if (value && PROOF_TYPES.includes(value as ProofType)) {
    return value as ProofType;
  }
  return 'paiement_soin';
}

function returnPath(proofType: ProofType): '/soins' | '/remboursements' | '/virements' {
  if (proofType === 'paiement_soin') return '/soins';
  if (proofType === 'virement_banque') return '/virements';
  return '/remboursements';
}

export default function SaisirSansFichierScreen() {
  const { proofType: proofTypeParam } = useLocalSearchParams<{
    proofType?: string;
  }>();
  const proofType = useMemo(
    () => parseProofType(proofTypeParam),
    [proofTypeParam],
  );
  const {
    activeBeneficiary,
    activeBeneficiaryId,
    createBatchWithLines,
    confirmLineValidation,
    confirmValidationAndCreateCare,
    lines,
  } = useProofStore();
  const confirm = useConfirm();

  const [form, setForm] = useState<ManualEntryForm>(EMPTY_MANUAL_ENTRY_FORM);
  const [error, setError] = useState<string | null>(null);
  const [duplicateMessage, setDuplicateMessage] = useState<string | null>(null);

  const isExpense = proofType === 'paiement_soin';
  const isCpam = proofType === 'releve_cpam';
  const isMutuelle = proofType === 'releve_mutuelle';
  const isVirement = proofType === 'virement_banque';

  function patch(partial: Partial<ManualEntryForm>) {
    setForm((prev) => ({ ...prev, ...partial }));
    setError(null);
  }

  async function save() {
    const parsed = parseManualEntry(proofType, form);
    if (!parsed.ok) {
      setError(parsed.message);
      return;
    }
    const duplicates = findManualEntryDuplicates(
      parsed.draft,
      lines,
      activeBeneficiaryId,
    );
    if (duplicates.length > 0) {
      const summary = duplicates
        .slice(0, 3)
        .map((line) => describeDuplicateMatch(line))
        .join('\n');
      setDuplicateMessage(
        `Même type, même date, même montant et même intitulé qu’une preuve déjà connue pour ce bénéficiaire.\n${summary}\n\nLa saisie n’est pas enregistrée.`,
      );
      return;
    }

    const ok = await confirm({
      title: 'Enregistrer cette saisie ?',
      message: `Seuls la date, le montant et l’intitulé (et les dates ou la source utiles) seront conservés pour ${
        activeBeneficiary
          ? beneficiaryDisplayName(activeBeneficiary)
          : 'le bénéficiaire actif'
      }.`,
      tone: 'primary',
      confirmLabel: 'Enregistrer',
      cancelLabel: 'Annuler',
    });
    if (!ok) {
      return;
    }

    const { pendingLineIds } = createBatchWithLines({
      proofType,
      sourceKind: 'manual',
      note: 'Saisie sans fichier',
      drafts: [
        {
          proofType,
          date: parsed.draft.date,
          paymentDate: parsed.draft.paymentDate,
          amountCents: parsed.draft.amountCents,
          label: parsed.draft.label,
          reference: parsed.draft.reference,
          operationNumber: parsed.draft.operationNumber,
          beneficiaryId: activeBeneficiaryId,
          confidence: 1,
          ocrSource: 'manual',
          bankSource: parsed.draft.bankSource,
        },
      ],
    });
    const lineId = pendingLineIds[0];
    if (!lineId) {
      setError('La saisie n’a pas pu être enregistrée.');
      return;
    }

    const linePatch = {
      date: parsed.draft.date,
      paymentDate: parsed.draft.paymentDate,
      amountCents: parsed.draft.amountCents,
      label: parsed.draft.label,
      reference: parsed.draft.reference,
    };

    if (isExpense) {
      confirmValidationAndCreateCare(lineId, linePatch, {
        category: parsed.draft.category,
      });
      router.replace('/(tabs)/soins');
      return;
    }

    confirmLineValidation(lineId, linePatch);
    router.replace({
      pathname: '/preuves/lier',
      params: { lineId },
    });
  }

  return (
    <Screen
      title="Saisir sans fichier"
      subtitle={`${PROOF_TYPE_LABELS[proofType]} — contrôle hebdomadaire, données minimales.`}
    >
      <ActiveBeneficiaryPicker />

      {isExpense ? (
        <FieldEditor
          label={DATE_FIELD_LABEL}
          value={form.date}
          onChangeText={(date) => patch({ date })}
          placeholder="JJ/MM/AAAA"
        />
      ) : null}
      {isCpam ? (
        <>
          <FieldEditor
            label="Date de l’acte (JJ/MM/AAAA)"
            value={form.date}
            onChangeText={(date) => patch({ date })}
            placeholder="JJ/MM/AAAA"
          />
          <FieldEditor
            label={CPAM_PAYMENT_DATE_FIELD_LABEL}
            value={form.paymentDate}
            onChangeText={(paymentDate) => patch({ paymentDate })}
            placeholder="JJ/MM/AAAA"
          />
        </>
      ) : null}
      {isMutuelle ? (
        <>
          <FieldEditor
            label="Date des soins (JJ/MM/AAAA)"
            value={form.date}
            onChangeText={(date) => patch({ date })}
            placeholder="JJ/MM/AAAA"
          />
          <FieldEditor
            label="Date du virement (JJ/MM/AAAA)"
            value={form.paymentDate}
            onChangeText={(paymentDate) => patch({ paymentDate })}
            placeholder="JJ/MM/AAAA"
          />
        </>
      ) : null}
      {isVirement ? (
        <FieldEditor
          label={DATE_FIELD_LABEL}
          value={form.date}
          onChangeText={(date) => patch({ date })}
          placeholder="JJ/MM/AAAA"
        />
      ) : null}

      <FieldEditor
        label={isExpense ? 'Montant payé (€)' : 'Montant (€)'}
        value={form.amount}
        onChangeText={(amount) => patch({ amount })}
        keyboardType="decimal-pad"
        placeholder="0,00"
      />

      {isVirement ? (
        <ChoiceChips
          label="Origine"
          value={form.bankSource}
          onChange={(bankSource) => patch({ bankSource })}
          options={[
            { value: 'cpam', label: 'CPAM' },
            { value: 'mutuelle', label: 'Mutuelle' },
          ]}
        />
      ) : (
        <FieldEditor
          label="Intitulé"
          value={form.label}
          onChangeText={(label) => patch({ label })}
        />
      )}

      {isExpense ? (
        <ChoiceChips
          label="Catégorie"
          value={form.category}
          onChange={(category: CareExpenseCategory) => patch({ category })}
          options={CARE_EXPENSE_CATEGORY_OPTIONS}
        />
      ) : null}

      {isCpam ? (
        <FieldEditor
          label="Référence (facultatif)"
          value={form.reference}
          onChangeText={(reference) => patch({ reference })}
        />
      ) : null}
      {isCpam ? (
        <FieldEditor
          label="Numéro d’opération (facultatif)"
          value={form.operationNumber}
          onChangeText={(operationNumber) => patch({ operationNumber })}
        />
      ) : null}
      {isMutuelle ? (
        <FieldEditor
          label="Référence"
          value={form.reference}
          onChangeText={(reference) => patch({ reference })}
        />
      ) : null}

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <PrimaryButton label="Enregistrer" onPress={() => void save()} />
      <PrimaryButton
        label="Retour"
        variant="secondary"
        onPress={() => router.replace(returnPath(proofType))}
      />

      <InfoModal
        visible={duplicateMessage != null}
        title="Doublon refusé"
        message={duplicateMessage ?? ''}
        dismissLabel="Compris"
        onDismiss={() => setDuplicateMessage(null)}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  error: {
    color: colors.danger,
    fontSize: 14,
    lineHeight: 20,
  },
});
