import { Pressable, StyleSheet, Text, View } from 'react-native';
import { CpamCalculationAccordion } from '@/components/preuves/CpamCalculationAccordion';
import { CpamDatesBlock } from '@/components/preuves/CpamDatesBlock';
import {
  buildCpamLotCalculation,
  datesForCpamLine,
} from '@/domain/cpamScreenDisplay';
import type { BankTransferSuggestion } from '@/domain/matchBankTransfer';
import { colors } from '@/theme/colors';
import type { ExtractedLine, ProofBatch } from '@/types/preuve';

type BankTransferSuggestionListProps = {
  suggestions: BankTransferSuggestion[];
  onConfirm: (suggestion: BankTransferSuggestion) => void;
  allLines?: ExtractedLine[];
  batches?: ProofBatch[];
  bankCreditDate?: string;
};

/**
 * Suggestions de rattachement virement CPAM — choix humain, jamais d’auto-lien.
 */
export function BankTransferSuggestionList({
  suggestions,
  onConfirm,
  allLines = [],
  batches = [],
  bankCreditDate,
}: BankTransferSuggestionListProps) {
  if (suggestions.length === 0) {
    return null;
  }

  return (
    <View style={styles.wrap}>
      <Text style={styles.heading}>Suggestions de rattachement</Text>
      <Text style={styles.hint}>
        D’abord le total de versement Ameli (montant égal, crédit le jour du
        versement ou jusqu’à 10 jours après), sinon le relevé déjà importé, un
        soin déjà saisi, ou un libellé probable. Un versement à 0,00 € n’attend
        pas de crédit. Vous confirmez : rien n’est lié tout seul. Un écart de
        montant est signalé, sans rattachement.
      </Text>
      {suggestions.map((item, index) => {
        const confirmable =
          item.confirmable !== false && item.kind !== 'cpam_ecart';
        const lotLine =
          item.lotDate != null
            ? allLines.find(
                (line) =>
                  line.proofType === 'releve_cpam' &&
                  line.paymentDate === item.lotDate &&
                  (item.lotAmountCents == null ||
                    line.paymentTotalCents === item.lotAmountCents) &&
                  line.role === 'versement_assure',
              ) ??
              allLines.find(
                (line) =>
                  line.proofType === 'releve_cpam' &&
                  line.paymentDate === item.lotDate,
              )
            : undefined;
        const calculation =
          item.lotDate != null
            ? buildCpamLotCalculation({
                line: lotLine,
                paymentDate: item.lotDate,
                paymentTotalCents: item.lotAmountCents,
                allLines,
                batches,
              })
            : null;
        const dates = lotLine
          ? {
              ...datesForCpamLine({ line: lotLine }),
              bankCreditDate,
            }
          : item.lotDate || bankCreditDate
            ? {
                ameliPaymentDate: item.lotDate,
                bankCreditDate,
              }
            : {};
        const summary = (
          <>
            <Text style={styles.kind}>
              {item.kind === 'cpam_line'
                ? 'Relevé CPAM'
                : item.kind === 'cpam_total'
                  ? 'Total de versement'
                  : item.kind === 'cpam_ecart'
                    ? 'Écart à vérifier'
                    : item.kind === 'care_heuristic'
                      ? 'Soin (heuristique)'
                      : 'Libellé probable'}
            </Text>
            <Text style={styles.title}>{item.title}</Text>
            <Text style={styles.detail}>{item.detail}</Text>
            <CpamDatesBlock dates={dates} />
          </>
        );
        return (
          <View
            key={`${item.kind}-${item.title}-${index}`}
            style={[styles.card, !confirmable && styles.ecartCard]}
          >
            {confirmable ? (
              <Pressable
                onPress={() => onConfirm(item)}
                accessibilityRole="button"
                style={styles.press}
              >
                {summary}
              </Pressable>
            ) : (
              summary
            )}
            {calculation ? (
              <CpamCalculationAccordion calculation={calculation} />
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 8,
  },
  heading: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.iconBanque,
  },
  hint: {
    fontSize: 12,
    lineHeight: 17,
    color: colors.textMuted,
  },
  card: {
    backgroundColor: colors.iconBanqueSoft,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    padding: 14,
    gap: 4,
  },
  ecartCard: {
    backgroundColor: colors.warningSoft,
  },
  kind: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.iconBanque,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  title: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.text,
  },
  detail: {
    fontSize: 13,
    lineHeight: 18,
    color: colors.textMuted,
  },
  press: {
    gap: 4,
  },
});
