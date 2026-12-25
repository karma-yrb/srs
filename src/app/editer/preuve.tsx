import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { ChoiceChips } from '@/components/ui/ChoiceChips';
import { EditFormActions } from '@/components/ui/EditFormActions';
import { ExclusiveSwitch } from '@/components/ui/ExclusiveSwitch';
import { NAV_ICON_THEME, type NavIconName } from '@/components/ui/NavIcon';
import { FieldEditor } from '@/components/ui/FieldEditor';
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
import { careStatusLabel } from '@/domain/soin/careStatus';
import { confirmDelete, useConfirm } from '@/state/ConfirmDialog';
import { useProofStore } from '@/state/ProofStore';
import { colors } from '@/theme/colors';
import {
  PROOF_TYPE_LABELS,
  PROOF_TYPES,
  type ProofType,
} from '@/types/preuve';
import type { CareExpenseCategory } from '@/types/remboursement';
import {
  DATE_FIELD_LABEL,
  formatDisplayDate,
  toInputDate,
  toStorageDate,
} from '@/utils/date';
import { centsToEuroLabel, centsToInput, euroInputToCents } from '@/utils/money';

function parcoursTheme(name: NavIconName) {
  const theme = NAV_ICON_THEME[name];
  return { tint: theme.tint, soft: theme.soft, icon: name };
}

const PARCOURS_OPTIONS = PROOF_TYPES.map((type) => {
  if (type === 'paiement_soin') {
    return {
      value: type,
      label: '1 · Dépenses',
      ...parcoursTheme('soins'),
    };
  }
  if (type === 'releve_cpam') {
    return {
      value: type,
      label: '2 · CPAM',
      ...parcoursTheme('remboursements'),
    };
  }
  if (type === 'releve_mutuelle') {
    return {
      value: type,
      label: '2 · Mutuelle',
      ...parcoursTheme('mutuelle'),
    };
  }
  return {
    value: type,
    label: '3 · Virements',
    ...parcoursTheme('banque'),
  };
});

export default function EditerPreuveScreen() {
  const { lineId } = useLocalSearchParams<{ lineId: string }>();
  const {
    lines,
    careExpenses,
    tagVocabulary,
    updateLine,
    updateCareExpense,
    unlinkLineFromCare,
    deleteLine,
    ensureTag,
  } = useProofStore();
  const confirm = useConfirm();

  const line = useMemo(
    () => lines.find((item) => item.id === lineId),
    [lineId, lines],
  );
  const linkedCare = useMemo(() => {
    if (!line?.careExpenseId) {
      return undefined;
    }
    return careExpenses.find((care) => care.id === line.careExpenseId);
  }, [careExpenses, line]);

  const [proofType, setProofType] = useState<ProofType>(
    line?.proofType ?? 'paiement_soin',
  );
  const [date, setDate] = useState(toInputDate(line?.date));
  const [paymentDate, setPaymentDate] = useState(
    toInputDate(line?.paymentDate),
  );
  const [amount, setAmount] = useState(centsToInput(line?.amountCents));
  const [label, setLabel] = useState(line?.label ?? '');
  const [reference, setReference] = useState(line?.reference ?? '');
  const [natureCode, setNatureCode] = useState(line?.natureCode ?? '');
  const [category, setCategory] = useState<CareExpenseCategory>(
    normalizeCareExpenseCategory(
      linkedCare?.category ??
        suggestCareExpenseCategory({
          natureCode: line?.natureCode,
          label: line?.label,
        }) ??
        'autre',
    ),
  );
  const [tagIds, setTagIds] = useState<string[]>(linkedCare?.tags ?? []);

  const softTagSuggestions = useMemo(
    () =>
      suggestTagLabelsFromLine({
        natureCode: natureCode || line?.natureCode,
        label: label || line?.label,
      }),
    [label, line?.label, line?.natureCode, natureCode],
  );

  if (!line) {
    return (
      <Screen title="Modifier la preuve" subtitle="Ligne introuvable.">
        <PrimaryButton
          label="Retour"
          onPress={() => router.replace('/(tabs)/preuves')}
        />
      </Screen>
    );
  }

  function save() {
    updateLine(line!.id, {
      proofType,
      date: toStorageDate(date) || undefined,
      paymentDate:
        proofType === 'releve_mutuelle'
          ? toStorageDate(paymentDate) || undefined
          : line!.paymentDate,
      amountCents: euroInputToCents(amount),
      label: label || undefined,
      reference: reference.trim() || undefined,
      natureCode: natureCode.trim().toUpperCase() || undefined,
    });
    if (linkedCare) {
      updateCareExpense(linkedCare.id, {
        category,
        tags: tagIds,
      });
    }
    router.back();
  }

  function remove() {
    void confirmDelete(confirm, {
      title: 'Supprimer cette preuve ?',
      message:
        'La ligne OCR sera retirée. Les soins / remboursements déjà créés restent, mais le lien sera perdu.',
      onConfirm: () => {
        deleteLine(line!.id);
        router.replace('/(tabs)/preuves');
      },
    });
  }

  function askUnlink() {
    void confirm({
      title: 'Retirer le lien soin ?',
      message:
        'La preuve repasse « à classer ». Le soin lui-même n’est pas supprimé.',
      tone: 'edit',
      confirmLabel: 'Retirer le lien',
    }).then((ok) => {
      if (ok) {
        unlinkLineFromCare(line!.id);
      }
    });
  }

  const amountCents = euroInputToCents(amount);

  return (
    <Screen
      title="Modifier la preuve"
      subtitle="Corrigez cette preuve — date, montant, intitulé, et catégorie / tags du soin lié."
    >
      <View style={styles.focusCard}>
        <Text style={styles.focusEyebrow}>Preuve en cours</Text>
        <Text style={styles.focusTitle}>
          {label.trim() || line.label || 'Sans intitulé'}
        </Text>
        <Text style={styles.focusMeta}>
          {PROOF_TYPE_LABELS[proofType]}
          {' · '}
          {formatDisplayDate(toStorageDate(date) || line.date)}
          {amountCents != null ? ` · ${centsToEuroLabel(amountCents)}` : ''}
        </Text>
      </View>

      <ExclusiveSwitch
        label="Étape du parcours"
        options={PARCOURS_OPTIONS}
        value={proofType}
        onChange={setProofType}
      />

      <FieldEditor
        label={
          proofType === 'releve_mutuelle'
            ? paymentDate || line.paymentDate
              ? 'Date des soins (JJ/MM/AAAA)'
              : DATE_FIELD_LABEL
            : DATE_FIELD_LABEL
        }
        value={date}
        onChangeText={setDate}
        placeholder="JJ/MM/AAAA"
      />
      {proofType === 'releve_mutuelle' ? (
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
        keyboardType="decimal-pad"
        placeholder="Saisir le montant"
      />
      <FieldEditor
        label="Intitulé"
        value={label}
        onChangeText={setLabel}
        placeholder="Ex. Consultation ORL"
      />
      <FieldEditor
        label="Réf liquidation CPAM (optionnel)"
        value={reference}
        onChangeText={setReference}
        placeholder="Saisir la réf CPAM"
      />
      <FieldEditor
        label="Code nature (optionnel)"
        value={natureCode}
        onChangeText={setNatureCode}
        placeholder="ex. PH7, G, CS"
      />

      {linkedCare ? (
        <>
          <View style={styles.linkCard}>
            <Text style={styles.linkLabel}>Soin lié</Text>
            <Text style={styles.linkTitle}>{linkedCare.label}</Text>
            <Text style={styles.linkMeta}>
              {formatDisplayDate(linkedCare.careDate)} ·{' '}
              {careStatusLabel(linkedCare.status)}
            </Text>
            <View style={styles.linkActions}>
              <PrimaryButton
                label="Changer le rattachement"
                variant="secondary"
                onPress={() =>
                  router.push({
                    pathname: '/preuves/lier',
                    params: {
                      lineId: line.id,
                      careCategory: category,
                      category,
                      tagIds: tagIds.join('|'),
                    },
                  })
                }
              />
              <PrimaryButton
                label="Retirer le lien"
                variant="danger"
                onPress={askUnlink}
              />
            </View>
          </View>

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
        </>
      ) : (
        <>
          <NoticeBanner
            tone="info"
            title="Aucun soin lié"
            message="Catégorie et tags s’éditent sur le soin. Rattachez cette preuve pour les gérer ici."
          />
          <PrimaryButton
            label="Rattacher à un soin"
            variant="secondary"
            onPress={() =>
              router.push({
                pathname: '/preuves/lier',
                params: { lineId: line.id },
              })
            }
          />
        </>
      )}

      <EditFormActions
        onSave={save}
        onCancel={() => router.back()}
        onDelete={remove}
        saveMessage={
          linkedCare
            ? 'La preuve et la catégorie / tags du soin lié seront enregistrés.'
            : 'Les champs de la preuve seront enregistrés.'
        }
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  focusCard: {
    backgroundColor: colors.accentSoft,
    borderRadius: 14,
    padding: 14,
    gap: 4,
  },
  focusEyebrow: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.accent,
    textTransform: 'uppercase',
  },
  focusTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: colors.text,
  },
  focusMeta: {
    fontSize: 13,
    color: colors.textMuted,
  },
  linkCard: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    padding: 14,
    gap: 6,
  },
  linkLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textMuted,
  },
  linkTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.text,
  },
  linkMeta: {
    fontSize: 12,
    color: colors.textMuted,
    marginBottom: 4,
  },
  linkActions: {
    gap: 8,
    marginTop: 4,
  },
});
