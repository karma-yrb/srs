import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps, ReactNode } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { CarePills } from '@/components/soins/CarePills';
import { EntityActions } from '@/components/ui/EntityActions';
import { careAmountDisplay } from '@/display/careAmountDisplay';
import {
  transferSentence,
  type CareReading,
  type SettlementPart,
} from '@/domain/soin/careSettlement';
import { useLayoutMode } from '@/hooks/useLayoutMode';
import { centsToEuroLabel } from '@/utils/money';
import { colors } from '@/theme/colors';
import { formatDayMonth, formatDisplayDate } from '@/utils/date';

type CareDetailModalProps = {
  visible: boolean;
  item: CareReading | null;
  tagLabels?: string[];
  onClose: () => void;
  onEdit: () => void;
  onDelete: () => void;
  /** Demande la confirmation « aucune part mutuelle due » (ou son retrait). */
  onToggleNoMutual: (next: boolean) => void;
  /** Demande la confirmation « aucune part CPAM due » (ou son retrait). */
  onToggleNoCpam: (next: boolean) => void;
};

type Line = { text: string; missing?: boolean };

/** Détail d’un soin depuis la Synthèse : payé, CPAM, mutuelle, reste, manques. */
export function CareDetailModal({
  visible,
  item,
  tagLabels = [],
  onClose,
  onEdit,
  onDelete,
  onToggleNoMutual,
  onToggleNoCpam,
}: CareDetailModalProps) {
  const { isWide } = useLayoutMode();

  if (!item) {
    return null;
  }

  const { settlement } = item;
  const careDate = item.careExpense.careDate;
  const day = (value?: string) => formatDayMonth(value, careDate);
  const euro = (cents?: number) => centsToEuroLabel(cents ?? 0);

  const paidLines = paidDetail();
  const cpamLines = partDetail(settlement.cpam, 'CPAM', 'Annoncé', false);
  const mutualLines = partDetail(settlement.mutual, 'mutuelle', 'Annoncée', true);
  const amount = careAmountDisplay(item.careExpense, item.cpam, item.mutual);

  function paidDetail(): Line[] {
    const { paid } = settlement;
    const when = paid.dateFromProof
      ? `le ${day(paid.date)}`
      : `(date du soin ${day(paid.date)})`;
    if (paid.tiersPayant) {
      const act = paid.tiersPayant;
      return [
        {
          text: `Réglé par la CPAM au praticien en tiers payant · ${euro(act.settledCents)} sur ${euro(act.paidCents)}`,
        },
        paid.known
          ? { text: `Reste payé ${when} · ${euro(paid.cents)}` }
          : { text: 'Reste payé non renseigné', missing: true },
      ];
    }
    if (!paid.known) {
      return [{ text: 'Montant payé non renseigné', missing: true }];
    }
    return [{ text: `Payé ${when} · ${euro(paid.cents)}` }];
  }

  function partDetail(
    part: SettlementPart,
    who: string,
    announcedWord: string,
    feminine: boolean,
  ): Line[] {
    const announced = part.announcedDate
      ? `${announcedWord} le ${day(part.announcedDate)}`
      : `${announcedWord} (date de versement inconnue)`;
    switch (part.state) {
      case 'manquant':
        return [
          { text: feminine ? 'Non annoncée' : 'Non annoncé', missing: true },
        ];
      case 'non_due':
        return [{ text: 'Aucune part due (confirmé)' }];
      case 'tiers_payant':
        return [
          {
            text: `Réglé au praticien le ${day(part.announcedDate)} · ${euro(part.cents)}`,
          },
          { text: 'Pas de virement attendu sur le compte' },
        ];
      case 'sans_virement':
        return [
          { text: `${announced} · net ${euro(part.cents)} après retenues` },
          { text: 'Rien à virer' },
        ];
      case 'recu':
        return [
          { text: `${announced} · ${euro(part.cents)}` },
          {
            text: part.transfer
              ? transferSentence(part.transfer, part.cents, careDate)
              : 'Virement reçu',
          },
        ];
      case 'annonce':
        return [
          { text: `${announced} · ${euro(part.cents)}` },
          {
            text: part.markedReceivedWithoutTransfer
              ? `Virement ${who} marqué reçu, aucun virement lié`
              : `Virement ${who} non reçu`,
            missing: true,
          },
        ];
    }
  }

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
          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.scrollContent}
            bounces={false}
          >
            <View style={[styles.titleRow, !isWide && styles.titleRowStacked]}>
              <Text
                style={[styles.title, !isWide && styles.titleStacked]}
                numberOfLines={2}
              >
                {item.careExpense.label}
              </Text>
              <EntityActions onEdit={onEdit} onDelete={onDelete} />
            </View>
            <CarePills
              category={item.careExpense.category}
              tagLabels={tagLabels}
              showAutre
              discrete
            />
            <Text style={styles.meta}>
              Soin du {formatDisplayDate(careDate)}
              {item.careExpense.practitioner
                ? ` · ${item.careExpense.practitioner}`
                : ''}
            </Text>

            <View
              style={[
                styles.state,
                settlement.settled ? styles.stateSettled : styles.stateOpen,
              ]}
            >
              <Ionicons
                name={settlement.settled ? 'checkmark-circle' : 'time-outline'}
                size={18}
                color={settlement.settled ? colors.success : colors.warning}
              />
              <Text
                style={[
                  styles.stateText,
                  {
                    color: settlement.settled ? colors.success : colors.warning,
                  },
                ]}
              >
                {settlement.settled
                  ? 'Soldé · payé, parts connues, virements liés'
                  : 'Non soldé'}
              </Text>
            </View>

            <Step
              color={colors.iconSoins}
              icon="card-outline"
              label="Payé"
              done={settlement.paid.known}
              lines={paidLines}
            />
            <Step
              color={colors.iconRemboursements}
              icon="medkit-outline"
              label="CPAM"
              done={settlement.cpam.state !== 'manquant'}
              lines={cpamLines}
              action={
                settlement.canConfirmNoCpam ? (
                  <CompactLink
                    label="Aucune part due"
                    color={colors.iconRemboursements}
                    onPress={() => onToggleNoCpam(true)}
                  />
                ) : settlement.cpam.state === 'non_due' ? (
                  <CompactLink
                    label="Annuler"
                    color={colors.textMuted}
                    onPress={() => onToggleNoCpam(false)}
                  />
                ) : null
              }
            />
            <Step
              color={colors.iconMutuelle}
              icon="shield-checkmark-outline"
              label="Mutuelle"
              done={settlement.mutual.state !== 'manquant'}
              lines={mutualLines}
              action={
                settlement.canConfirmNoMutual ? (
                  <CompactLink
                    label="Aucune part due"
                    color={colors.iconMutuelle}
                    onPress={() => onToggleNoMutual(true)}
                  />
                ) : settlement.mutual.state === 'non_due' ? (
                  <CompactLink
                    label="Annuler"
                    color={colors.textMuted}
                    onPress={() => onToggleNoMutual(false)}
                  />
                ) : null
              }
            />

            <View style={styles.amountBox}>
              {settlement.remainingAnnouncedCents != null ? (
                <View style={styles.amountRow}>
                  <View style={styles.amountCol}>
                    <Text style={styles.amountLabel}>Reste à charge annoncé</Text>
                    <Text style={styles.amountValue}>
                      {euro(settlement.remainingAnnouncedCents)}
                    </Text>
                  </View>
                  <View style={styles.amountCol}>
                    <Text style={styles.amountLabel}>Reste à charge confirmé</Text>
                    <Text style={styles.amountValue}>
                      {euro(settlement.remainingConfirmedCents ?? 0)}
                    </Text>
                    <Text style={styles.amountHint}>
                      parts dont le virement est lié
                    </Text>
                  </View>
                </View>
              ) : (
                <View style={styles.amountCol}>
                  <Text style={styles.amountLabel}>Reste à charge</Text>
                  <Text style={styles.amountValueMuted}>
                    inconnu tant que le montant payé manque
                  </Text>
                  {amount.tone === 'announced' ? (
                    <Text style={styles.amountHint}>{amount.text}</Text>
                  ) : null}
                </View>
              )}
            </View>

            {settlement.missing.length > 0 ? (
              <View style={styles.missingBox}>
                <Text style={styles.section}>Ce qui manque</Text>
                {settlement.missing.map((text) => (
                  <View key={text} style={styles.missingRow}>
                    <Ionicons
                      name="ellipse-outline"
                      size={10}
                      color={colors.warning}
                      style={styles.missingIcon}
                    />
                    <Text style={styles.missingText}>{text}</Text>
                  </View>
                ))}
              </View>
            ) : null}

            {item.careExpense.notes ? (
              <Text style={styles.notes}>{item.careExpense.notes}</Text>
            ) : null}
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

function Step({
  color,
  icon,
  label,
  done,
  lines,
  action,
}: {
  color: string;
  icon: ComponentProps<typeof Ionicons>['name'];
  label: string;
  done: boolean;
  lines: Line[];
  action?: ReactNode;
}) {
  return (
    <View style={styles.step}>
      <View
        style={[
          styles.stepIcon,
          done
            ? { backgroundColor: color }
            : { borderColor: color, borderWidth: 1.5 },
        ]}
      >
        <Ionicons name={icon} size={14} color={done ? '#FFFFFF' : color} />
      </View>
      <View style={styles.stepText}>
        <View style={styles.stepHead}>
          <Text style={[styles.stepLabel, { color }]}>{label}</Text>
          {action}
        </View>
        {lines.map((line) => (
          <Text
            key={line.text}
            style={[styles.stepLine, line.missing && styles.stepLineMissing]}
          >
            {line.text}
          </Text>
        ))}
      </View>
    </View>
  );
}

function CompactLink({
  label,
  color,
  onPress,
}: {
  label: string;
  color: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => [
        styles.compactLink,
        { borderColor: color },
        pressed && styles.pressed,
      ]}
    >
      <Text style={[styles.compactLinkLabel, { color }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(27, 43, 40, 0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  card: {
    width: '100%',
    maxWidth: 560,
    backgroundColor: colors.surface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 18,
    gap: 10,
    maxHeight: '90%',
  },
  scroll: {
    flexGrow: 0,
  },
  scrollContent: {
    gap: 10,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  titleRowStacked: {
    flexDirection: 'column',
    alignItems: 'stretch',
  },
  title: {
    flex: 1,
    minWidth: 0,
    fontSize: 18,
    fontWeight: '700',
    color: colors.text,
  },
  titleStacked: {
    flex: 0,
    width: '100%',
  },
  meta: {
    fontSize: 13,
    color: colors.textMuted,
    lineHeight: 18,
  },
  state: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  stateSettled: {
    backgroundColor: colors.successSoft,
  },
  stateOpen: {
    backgroundColor: colors.warningSoft,
  },
  stateText: {
    fontSize: 14,
    fontWeight: '700',
    flexShrink: 1,
  },
  step: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    paddingVertical: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  stepIcon: {
    width: 24,
    height: 24,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  stepText: {
    flex: 1,
    gap: 2,
  },
  stepHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  stepLabel: {
    fontSize: 14,
    fontWeight: '700',
  },
  stepLine: {
    fontSize: 13,
    color: colors.text,
    lineHeight: 18,
  },
  stepLineMissing: {
    color: colors.textMuted,
    fontStyle: 'italic',
  },
  compactLink: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  compactLinkLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  amountBox: {
    backgroundColor: colors.summaryReste,
    borderRadius: 12,
    padding: 12,
  },
  amountRow: {
    flexDirection: 'row',
    gap: 12,
  },
  amountCol: {
    flex: 1,
    gap: 2,
  },
  amountLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textMuted,
  },
  amountValue: {
    fontSize: 20,
    fontWeight: '700',
    color: colors.iconSynthese,
  },
  amountValueMuted: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.textMuted,
  },
  amountHint: {
    fontSize: 11,
    color: colors.textMuted,
  },
  missingBox: {
    backgroundColor: colors.warningSoft,
    borderRadius: 12,
    padding: 12,
    gap: 4,
  },
  section: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.warning,
  },
  missingRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  missingIcon: {
    marginTop: 4,
  },
  missingText: {
    flex: 1,
    fontSize: 13,
    color: colors.text,
    lineHeight: 18,
  },
  notes: {
    fontSize: 12,
    color: colors.textMuted,
    lineHeight: 17,
  },
  closeButton: {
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
