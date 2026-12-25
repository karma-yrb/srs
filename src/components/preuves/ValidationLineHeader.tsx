import { StyleSheet, Text, View } from 'react-native';
import { CpamDatesBlock } from '@/components/preuves/CpamDatesBlock';
import type { CpamScreenDates } from '@/display/cpamScreenDisplay';
import { formatReferenceMeta } from '@/domain/cpam/cpamMatching';
import { colors } from '@/theme/colors';
import { PROOF_TYPE_LABELS, type ProofType } from '@/types/preuve';
import { formatDisplayDate } from '@/utils/date';

type Props = {
  proofType: ProofType;
  hasDuplicate: boolean;
  date: string;
  fallbackDate?: string;
  isMutuelle: boolean;
  paymentDate: string;
  storedPaymentDate?: string;
  showCpamPaymentDate: boolean;
  parsedCpamPaymentIso?: string;
  sourceLabel: string;
  confidence: number;
  lotLabel: string;
  principalAmountLabel?: string | null;
  reference?: string;
  natureCode?: string;
  showCpamOrBankDates: boolean;
  cpamDates: CpamScreenDates;
  storedActDate?: string;
};

/** En-tête de ligne : type, dates, source, calcul déjà extrait. */
export function ValidationLineHeader({
  proofType,
  hasDuplicate,
  date,
  fallbackDate,
  isMutuelle,
  paymentDate,
  storedPaymentDate,
  showCpamPaymentDate,
  parsedCpamPaymentIso,
  sourceLabel,
  confidence,
  lotLabel,
  principalAmountLabel,
  reference,
  natureCode,
  showCpamOrBankDates,
  cpamDates,
  storedActDate,
}: Props) {
  const referenceMeta = formatReferenceMeta(reference, natureCode);
  return (
    <>
      <View style={styles.metaBox}>
        <Text style={styles.metaTitle}>
          {PROOF_TYPE_LABELS[proofType]}
          {hasDuplicate ? ' · Doublon' : ''}
        </Text>
        <Text style={styles.metaText}>
          {formatDisplayDate(date || fallbackDate)}
          {isMutuelle && (paymentDate || storedPaymentDate)
            ? ` · virement ${formatDisplayDate(paymentDate || storedPaymentDate)}`
            : ''}
          {showCpamPaymentDate && parsedCpamPaymentIso
            ? ` · versement ${formatDisplayDate(parsedCpamPaymentIso)}`
            : ''}
          {' · '}
          {sourceLabel}
          {` · ${Math.round(confidence * 100)}%`}
          {lotLabel}
          {principalAmountLabel ? ` · ${principalAmountLabel}` : ''}
        </Text>
        {referenceMeta ? (
          <Text style={styles.metaText}>{referenceMeta}</Text>
        ) : null}
      </View>

      {showCpamOrBankDates ? <CpamDatesBlock dates={cpamDates} /> : null}

      {isMutuelle && storedPaymentDate ? (
        <View style={styles.metaBox}>
          {storedActDate ? (
            <Text style={styles.metaText}>
              Date des soins · {formatDisplayDate(storedActDate)}
            </Text>
          ) : null}
          <Text style={styles.metaText}>
            Date du virement · {formatDisplayDate(storedPaymentDate)}
          </Text>
        </View>
      ) : null}
    </>
  );
}

export function ValidationRawText({ rawText }: { rawText: string }) {
  return (
    <View style={styles.rawBox}>
      <Text style={styles.rawLabel}>Texte source (non conservé)</Text>
      <Text style={styles.rawText}>{rawText}</Text>
    </View>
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
