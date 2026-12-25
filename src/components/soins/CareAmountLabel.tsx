import { StyleSheet, Text, type StyleProp, type TextStyle } from 'react-native';
import {
  careAmountDisplay,
  type CareAmountTone,
} from '@/display/careAmountDisplay';
import { colors } from '@/theme/colors';
import type {
  CareExpense,
  CpamReimbursement,
  MutualReimbursement,
} from '@/types/remboursement';

type CareAmountLabelProps = {
  care: CareExpense;
  cpam?: CpamReimbursement | null;
  mutual?: MutualReimbursement | null;
  style?: StyleProp<TextStyle>;
};

export function amountToneStyle(
  tone: CareAmountTone,
): StyleProp<TextStyle> {
  if (tone === 'missing') {
    return [styles.amount, styles.amountMissing];
  }
  if (tone === 'announced') {
    return [styles.amount, styles.amountAnnounced];
  }
  return styles.amount;
}

/** Montant soin : payé, versé annoncé CPAM/mutuelle, ou « non renseigné ». */
export function CareAmountLabel({
  care,
  cpam,
  mutual,
  style,
}: CareAmountLabelProps) {
  const display = careAmountDisplay(care, cpam, mutual);
  return (
    <Text style={[amountToneStyle(display.tone), style]}>{display.text}</Text>
  );
}

const styles = StyleSheet.create({
  amount: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.accent,
    maxWidth: 148,
    textAlign: 'right',
  },
  amountAnnounced: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textMuted,
    lineHeight: 15,
  },
  amountMissing: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textMuted,
    fontStyle: 'italic',
    lineHeight: 15,
  },
});
