import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { mutualLotChildren } from '@/domain/mutuelle/mutualLotSplit';
import { colors } from '@/theme/colors';
import type { ExtractedLine } from '@/types/preuve';
import { formatDisplayDate } from '@/utils/date';
import { centsToEuroLabel } from '@/utils/money';

type Props = {
  lot: ExtractedLine;
  lines: ExtractedLine[];
  careLabel: (careExpenseId?: string) => string | undefined;
};

/** Détail d’un lot mutuelle éclaté : un soin par ligne, y compris 0,00 €. */
export function MutualLotDetail({ lot, lines, careLabel }: Props) {
  const children = mutualLotChildren(lot.mutualLotId ?? lot.id, lines);
  if (children.length === 0) {
    return null;
  }
  return (
    <View style={styles.wrap}>
      <Text style={styles.heading}>Détail du lot</Text>
      {lot.paymentDate ? (
        <Text style={styles.meta}>
          Date du virement · {formatDisplayDate(lot.paymentDate)}
        </Text>
      ) : null}
      {lot.reference ? (
        <Text style={styles.meta}>Référence · {lot.reference}</Text>
      ) : null}
      {children.map((child) => {
        const attached = careLabel(child.careExpenseId);
        const zero = (child.amountCents ?? 0) <= 0;
        return (
          <View key={child.id} style={styles.row}>
            <Text style={styles.line}>
              {formatDisplayDate(child.date)} · {child.label ?? 'Soin'} ·{' '}
              {centsToEuroLabel(child.amountCents ?? 0)}
              {attached ? ` · ${attached}` : ''}
              {zero ? ' · aucun virement attendu' : ''}
            </Text>
            {!child.careExpenseId ? (
              <PrimaryButton
                label="Rattacher à un soin"
                variant="secondary"
                tint={colors.edit}
                onPress={() =>
                  router.push({
                    pathname: '/preuves/lier',
                    params: { lineId: child.id },
                  })
                }
              />
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 6,
    marginTop: 4,
  },
  heading: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.iconMutuelle,
  },
  meta: {
    fontSize: 12,
    color: colors.textMuted,
  },
  row: {
    gap: 6,
  },
  line: {
    fontSize: 13,
    lineHeight: 18,
    color: colors.text,
  },
});
