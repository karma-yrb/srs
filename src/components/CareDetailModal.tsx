import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { CarePills } from '@/components/CarePills';
import { EntityActions } from '@/components/EntityActions';
import { careAmountDisplay } from '@/domain/careAmountDisplay';
import { careStatusLabel } from '@/domain/careStatus';
import { centsToEuroLabel } from '@/utils/money';
import { colors } from '@/theme/colors';
import type { CareReconciliation } from '@/types/remboursement';
import { formatDisplayDate } from '@/utils/date';

type CareDetailModalProps = {
  visible: boolean;
  item: CareReconciliation | null;
  tagLabels?: string[];
  onClose: () => void;
  onEdit: () => void;
  onDelete: () => void;
};

type PresenceRow = {
  label: string;
  present: boolean;
  detail: string;
};

function presenceRows(item: CareReconciliation): PresenceRow[] {
  const paid = item.careExpense.amountPaidCents > 0;
  const cpam =
    item.cpam && item.cpam.status !== 'absent' && item.cpam.amountCents > 0
      ? item.cpam
      : null;
  const mutual =
    item.mutual &&
    item.mutual.status !== 'absent' &&
    item.mutual.amountCents > 0
      ? item.mutual
      : null;
  const banks = item.linkedTransfers;

  return [
    {
      label: 'Montant payé',
      present: paid,
      detail: paid
        ? centsToEuroLabel(item.careExpense.amountPaidCents)
        : 'manquant',
    },
    {
      label: 'CPAM',
      present: Boolean(cpam),
      detail: cpam
        ? `${centsToEuroLabel(cpam.amountCents)} · ${cpam.status}${
            cpam.reference ? ` · réf ${cpam.reference}` : ''
          }`
        : 'absent',
    },
    {
      label: 'Mutuelle',
      present: Boolean(mutual),
      detail: mutual
        ? `${centsToEuroLabel(mutual.amountCents)} · ${mutual.status}${
            mutual.reference ? ` · réf ${mutual.reference}` : ''
          }`
        : 'absente',
    },
    {
      label: 'Virements reçus',
      present: banks.length > 0,
      detail:
        banks.length > 0
          ? banks
              .map(
                (transfer) =>
                  `${centsToEuroLabel(transfer.amountCents)} · ${transfer.source}`,
              )
              .join(' · ')
          : 'aucun virement lié',
    },
  ];
}

/** Détail d’un soin depuis la Synthèse : présent / manquant + actions. */
export function CareDetailModal({
  visible,
  item,
  tagLabels = [],
  onClose,
  onEdit,
  onDelete,
}: CareDetailModalProps) {
  if (!item) {
    return null;
  }

  const amount = careAmountDisplay(item.careExpense, item.cpam, item.mutual);
  const rows = presenceRows(item);
  const paidKnown = item.careExpense.amountPaidCents > 0;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <View style={styles.backdrop}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Fermer le détail"
          style={StyleSheet.absoluteFill}
          onPress={onClose}
        />
        <View style={styles.card} accessibilityRole="summary">
          <View style={styles.titleRow}>
            <Text style={styles.title} numberOfLines={2}>
              {item.careExpense.label}
            </Text>
            <EntityActions onEdit={onEdit} onDelete={onDelete} />
          </View>
          <CarePills
            category={item.careExpense.category}
            tagLabels={tagLabels}
            showAutre
          />
          <Text style={styles.meta}>
            {formatDisplayDate(item.careExpense.careDate)}
            {item.careExpense.practitioner
              ? ` · ${item.careExpense.practitioner}`
              : ''}{' '}
            · {careStatusLabel(item.careExpense.status)}
          </Text>

          <View style={styles.amountBox}>
            <Text style={styles.amountLabel}>
              {paidKnown ? 'Reste à charge' : 'Montant affiché'}
            </Text>
            <Text style={styles.amountValue}>
              {paidKnown
                ? centsToEuroLabel(item.remainingChargeCents)
                : amount.text}
            </Text>
          </View>

          {item.careExpense.notes ? (
            <Text style={styles.notes}>{item.careExpense.notes}</Text>
          ) : null}

          <Text style={styles.section}>Présent / manquant</Text>
          <ScrollView style={styles.rows} bounces={false}>
            {rows.map((row) => (
              <View key={row.label} style={styles.row}>
                <View
                  style={[
                    styles.dot,
                    row.present ? styles.dotPresent : styles.dotMissing,
                  ]}
                />
                <View style={styles.rowText}>
                  <Text style={styles.rowLabel}>{row.label}</Text>
                  <Text
                    style={[
                      styles.rowDetail,
                      !row.present && styles.rowDetailMissing,
                    ]}
                  >
                    {row.detail}
                  </Text>
                </View>
              </View>
            ))}
          </ScrollView>

          <Pressable
            accessibilityRole="button"
            onPress={onClose}
            style={({ pressed }) => [
              styles.closeButton,
              pressed && styles.pressed,
            ]}
          >
            <Text style={styles.closeLabel}>Fermer</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(27, 43, 40, 0.45)',
    justifyContent: 'center',
    padding: 20,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 18,
    gap: 10,
    maxHeight: '88%',
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  title: {
    flex: 1,
    minWidth: 0,
    fontSize: 18,
    fontWeight: '700',
    color: colors.text,
  },
  meta: {
    fontSize: 13,
    color: colors.textMuted,
    lineHeight: 18,
  },
  amountBox: {
    backgroundColor: colors.summaryReste,
    borderRadius: 12,
    padding: 12,
    gap: 4,
  },
  amountLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textMuted,
  },
  amountValue: {
    fontSize: 20,
    fontWeight: '700',
    color: colors.accent,
  },
  notes: {
    fontSize: 12,
    color: colors.textMuted,
    lineHeight: 17,
  },
  section: {
    marginTop: 4,
    fontSize: 13,
    fontWeight: '700',
    color: colors.text,
  },
  rows: {
    maxHeight: 220,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 999,
    marginTop: 4,
  },
  dotPresent: {
    backgroundColor: colors.success,
  },
  dotMissing: {
    backgroundColor: colors.warning,
  },
  rowText: {
    flex: 1,
    gap: 2,
  },
  rowLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text,
  },
  rowDetail: {
    fontSize: 13,
    color: colors.textMuted,
    lineHeight: 18,
  },
  rowDetailMissing: {
    fontStyle: 'italic',
  },
  closeButton: {
    marginTop: 4,
    alignSelf: 'flex-end',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: colors.accentSoft,
  },
  closeLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.accent,
  },
  pressed: {
    opacity: 0.8,
  },
});
