import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { CpamCalculationAccordion } from '@/components/preuves/CpamCalculationAccordion';
import { CpamDatesBlock } from '@/components/preuves/CpamDatesBlock';
import { NoticeBanner } from '@/components/ui/NoticeBanner';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { formatReferenceMeta } from '@/domain/cpam/cpamMatching';
import { resolveRetenueActDate } from '@/domain/cpam/cpamRetenueMatching';
import {
  queuePriorityHeaderHint,
  type QueuePriorityResult,
} from '@/domain/preuves/queuePriority';
import { canSplitMutualLotLine } from '@/domain/mutuelle/mutualLotSplit';
import { isZeroMutualLotCare } from '@/domain/mutuelle/mutualLotFields';
import {
  buildCpamLotCalculation,
  cpamLinkHeaderAmountLabel,
  datesForCpamLine,
} from '@/display/cpamScreenDisplay';
import { colors } from '@/theme/colors';
import { PROOF_TYPE_LABELS, type ExtractedLine, type ProofBatch } from '@/types/preuve';
import type { BankTransfer } from '@/types/remboursement';
import { formatDisplayDate } from '@/utils/date';
import type { CpamRefGroup } from '@/domain/cpam/cpamMatching';

type Props = {
  line: ExtractedLine;
  lines: ExtractedLine[];
  batches: ProofBatch[];
  bankTransfers: BankTransfer[];
  refGroup: CpamRefGroup | null;
  priority?: QueuePriorityResult | null;
};

/** Résumé de la ligne à rattacher : dates, montants, lot mutuelle, calcul CPAM. */
export function LinkLineSummary({
  line,
  lines,
  batches,
  bankTransfers,
  refGroup,
  priority,
}: Props) {
  const amountLabel = cpamLinkHeaderAmountLabel(line, refGroup);
  const resolvedActDate =
    line.date ??
    (line.proofType === 'releve_cpam'
      ? resolveRetenueActDate(line, lines).date
      : undefined);
  const referenceMeta = [
    formatReferenceMeta(line.reference, line.natureCode),
    line.operationNumber ? `n° ${line.operationNumber}` : undefined,
  ]
    .filter(Boolean)
    .join(' · ');
  const calculation =
    line.proofType === 'releve_cpam'
      ? buildCpamLotCalculation({
          line,
          allLines: lines,
          batches,
        })
      : null;

  return (
    <View style={styles.summary}>
      {resolvedActDate ? (
        <Text style={styles.summaryDate}>{formatDisplayDate(resolvedActDate)}</Text>
      ) : (
        <Text style={styles.summaryDateMissing}>Date manquante</Text>
      )}
      <Text style={styles.summaryTitle}>{line.label ?? 'Ligne OCR'}</Text>
      <Text style={styles.summaryMeta}>
        {PROOF_TYPE_LABELS[line.proofType]}
        {amountLabel ? ` · ${amountLabel}` : ''}
      </Text>
      {line.proofType === 'releve_cpam' ? (
        <CpamDatesBlock
          dates={datesForCpamLine({
            line,
            bankTransfers,
            pendingBankLines: lines,
          })}
        />
      ) : null}
      {line.proofType === 'virement_banque' && line.date ? (
        <CpamDatesBlock dates={{ bankCreditDate: line.date }} />
      ) : null}
      {line.proofType === 'releve_mutuelle' && line.paymentDate ? (
        <View>
          {line.date ? (
            <Text style={styles.summaryMeta}>
              Date des soins · {formatDisplayDate(line.date)}
            </Text>
          ) : null}
          <Text style={styles.summaryMeta}>
            Date du virement · {formatDisplayDate(line.paymentDate)}
          </Text>
        </View>
      ) : null}
      {canSplitMutualLotLine(line) ? (
        <NoticeBanner
          tone="mutuelle"
          title="Lot Plusieurs soins"
          message="Sans détail, rattachez ce lot comme un seul remboursement. Si vous avez le détail par soin, éclatez-le : la somme des montants doit égaler le lot."
        />
      ) : null}
      {canSplitMutualLotLine(line) ? (
        <PrimaryButton
          label="Éclater le lot"
          variant="secondary"
          tint={colors.edit}
          onPress={() =>
            router.push({
              pathname: '/preuves/eclater',
              params: { lineId: line.id },
            })
          }
        />
      ) : null}
      {isZeroMutualLotCare(line) ? (
        <NoticeBanner
          tone="info"
          title="Soin à 0,00 €"
          message="Ce soin n’attend aucun virement. Il reste visible dans le détail du lot. Choisissez le soin ci-dessous, sans suggestion automatique."
        />
      ) : null}
      {calculation ? (
        <CpamCalculationAccordion calculation={calculation} />
      ) : null}
      {referenceMeta ? (
        <Text style={styles.summaryMeta}>{referenceMeta}</Text>
      ) : null}
      {priority ? (
        <Text style={styles.priorityMeta}>
          {queuePriorityHeaderHint(priority)}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  summary: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    padding: 14,
    gap: 4,
  },
  summaryDate: {
    fontSize: 22,
    fontWeight: '800',
    color: colors.accent,
    letterSpacing: 0.2,
  },
  summaryDateMissing: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.warning,
  },
  summaryTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.text,
  },
  summaryMeta: {
    fontSize: 13,
    color: colors.textMuted,
  },
  priorityMeta: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.accent,
  },
});
