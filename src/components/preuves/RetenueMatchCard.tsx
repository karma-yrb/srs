import { StyleSheet, Text, View } from 'react-native';
import { CareLinkRow } from '@/components/preuves/CareLinkRow';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import type { RetenueCareMatchResult } from '@/domain/cpam/cpamRetenueMatching';
import type { TagEntry } from '@/domain/soin/careTags';
import { colors } from '@/theme/colors';
import type {
  CareExpense,
  CpamReimbursement,
  MutualReimbursement,
} from '@/types/remboursement';
import { formatDisplayDate } from '@/utils/date';
import { centsToEuroLabel } from '@/utils/money';

type Props = {
  match: RetenueCareMatchResult;
  tagVocabulary: TagEntry[];
  cpamReimbursements: CpamReimbursement[];
  mutualReimbursements: MutualReimbursement[];
  /** Montant CPAM net prévu après rattachement, par careId. */
  netPreviewByCareId: Record<string, number | undefined>;
  /** Libellé du bouton principal quand un seul soin correspond. */
  uniqueActionLabel: string;
  onSelectCare: (care: CareExpense) => void;
};

function netReasonLabel(
  existing: CpamReimbursement | undefined,
  netCents: number | undefined,
): string | undefined {
  if (netCents == null) {
    return undefined;
  }
  if (existing) {
    return `CPAM ${centsToEuroLabel(existing.amountCents)} → ${centsToEuroLabel(netCents)} net`;
  }
  return `CPAM net après lien : ${centsToEuroLabel(netCents)}`;
}

/**
 * Clés d’une retenue CPAM (date, nature, bénéficiaire, montant, numéro)
 * et soin(s) trouvé(s) sans inventer de probabilité.
 */
export function RetenueMatchCard({
  match,
  tagVocabulary,
  cpamReimbursements,
  mutualReimbursements,
  netPreviewByCareId,
  uniqueActionLabel,
  onSelectCare,
}: Props) {
  const { keys } = match;
  const title =
    match.kind === 'differee'
      ? 'Retenue différée · clés de rapprochement'
      : 'Retenue du même relevé · clés de rapprochement';

  const statusTitle =
    match.status === 'unique'
      ? '1 soin trouvé'
      : match.status === 'ambiguous'
        ? `${match.matches.length} soins possibles (le relevé ne les départage pas)`
        : match.status === 'missing_date'
          ? 'Date de l’acte manquante'
          : 'Aucun soin trouvé';

  const statusToneStyle =
    match.status === 'unique'
      ? styles.statusUnique
      : match.status === 'ambiguous' || match.status === 'missing_date'
        ? styles.statusWarning
        : styles.statusNeutral;

  return (
    <View style={styles.card}>
      <Text style={styles.title}>{title}</Text>

      <View style={styles.keysList}>
        <KeyRow
          label="Date de l’acte"
          value={
            keys.actDate
              ? `${formatDisplayDate(keys.actDate)}${
                  keys.actDateFromSameRef ? ' (reprise de la même réf)' : ''
                }`
              : 'Manquante'
          }
          missing={!keys.actDate}
        />
        <KeyRow label="Nature" value={keys.nature} />
        {keys.beneficiaryName ? (
          <KeyRow label="Bénéficiaire" value={keys.beneficiaryName} />
        ) : null}
        <KeyRow
          label="Montant"
          value={
            keys.amountCents != null
              ? centsToEuroLabel(keys.amountCents)
              : 'Manquant'
          }
          missing={keys.amountCents == null}
        />
        {keys.operationNumber ? (
          <KeyRow label="Numéro de retenue" value={keys.operationNumber} />
        ) : null}
        {keys.reference ? (
          <KeyRow label="Réf du bloc" value={keys.reference} />
        ) : null}
      </View>

      <View style={[styles.statusBox, statusToneStyle]}>
        <Text style={styles.statusTitle}>{statusTitle}</Text>
        <Text style={styles.explanation}>{match.explanation}</Text>
      </View>

      {match.matches.map((care) => {
        const existingCpam = cpamReimbursements.find(
          (item) => item.careExpenseId === care.id,
        );
        const mutual = mutualReimbursements.find(
          (item) => item.careExpenseId === care.id,
        );
        const netLabel = netReasonLabel(
          existingCpam,
          netPreviewByCareId[care.id],
        );
        const reasons = [
          existingCpam ? 'A déjà une ligne CPAM' : undefined,
          netLabel,
        ].filter((item): item is string => Boolean(item));

        return (
          <View key={care.id} style={styles.matchItem}>
            <CareLinkRow
              care={care}
              tagVocabulary={tagVocabulary}
              cpam={existingCpam}
              mutual={mutual}
              reasons={reasons}
              onPress={() => onSelectCare(care)}
            />
            {match.status === 'unique' ? (
              <PrimaryButton
                label={uniqueActionLabel}
                onPress={() => onSelectCare(care)}
              />
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

function KeyRow({
  label,
  value,
  missing = false,
}: {
  label: string;
  value: string;
  missing?: boolean;
}) {
  return (
    <View style={styles.keyRow}>
      <Text style={styles.keyLabel}>{label}</Text>
      <Text style={[styles.keyValue, missing && styles.keyMissing]}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.editBorder,
    borderRadius: 14,
    padding: 14,
    gap: 10,
  },
  title: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.iconRemboursements,
  },
  keysList: {
    gap: 4,
    backgroundColor: colors.surfaceMuted,
    borderRadius: 10,
    padding: 10,
  },
  keyRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    gap: 12,
  },
  keyLabel: {
    fontSize: 12,
    color: colors.textMuted,
    flexShrink: 0,
  },
  keyValue: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.text,
    textAlign: 'right',
    flexShrink: 1,
  },
  keyMissing: {
    color: colors.warning,
  },
  statusBox: {
    borderRadius: 10,
    padding: 10,
    gap: 3,
    borderWidth: 1,
  },
  statusUnique: {
    backgroundColor: colors.accentSoft,
    borderColor: colors.summaryResteBorder,
  },
  statusWarning: {
    backgroundColor: colors.warningSoft,
    borderColor: colors.editBorder,
  },
  statusNeutral: {
    backgroundColor: colors.background,
    borderColor: colors.border,
  },
  statusTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.text,
  },
  explanation: {
    fontSize: 13,
    lineHeight: 18,
    color: colors.textMuted,
  },
  matchItem: {
    gap: 8,
  },
});
