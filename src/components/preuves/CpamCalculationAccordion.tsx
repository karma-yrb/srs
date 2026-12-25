import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { CpamLotCalculation } from '@/display/cpamScreenDisplay';
import { colors } from '@/theme/colors';
import { formatDisplayDate } from '@/utils/date';
import { centsToEuroLabel } from '@/utils/money';

type Props = {
  calculation: CpamLotCalculation;
};

/**
 * Détail du calcul CPAM, fermé par défaut.
 * Base, taux, montant versé, retenues datées, net.
 */
export function CpamCalculationAccordion({ calculation }: Props) {
  const [expanded, setExpanded] = useState(false);

  return (
    <View style={styles.wrap}>
      <Pressable
        onPress={() => setExpanded((prev) => !prev)}
        style={({ pressed }) => [styles.header, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        accessibilityLabel={`Détail du calcul. ${expanded ? 'Replier' : 'Déplier'}`}
      >
        <Text style={styles.title}>Détail du calcul</Text>
        <Ionicons
          name={expanded ? 'chevron-down' : 'chevron-forward'}
          size={18}
          color={colors.textMuted}
        />
      </Pressable>
      {expanded ? (
        <View style={styles.body}>
          {calculation.baseCents != null ? (
            <Text style={styles.row}>
              Base · {centsToEuroLabel(calculation.baseCents)}
            </Text>
          ) : null}
          {calculation.ratePercent != null ? (
            <Text style={styles.row}>Taux · {calculation.ratePercent} %</Text>
          ) : null}
          {calculation.versedCents != null ? (
            <Text style={styles.row}>
              Montant versé · {centsToEuroLabel(calculation.versedCents)}
            </Text>
          ) : null}
          {calculation.withholdings.length > 0 ? (
            <View style={styles.withholdings}>
              <Text style={styles.row}>Retenues</Text>
              {calculation.withholdings.map((item, index) => (
                <Text
                  key={`${item.date ?? 'sans-date'}-${item.amountCents}-${index}`}
                  style={styles.withholding}
                >
                  {item.date ? `${formatDisplayDate(item.date)} · ` : ''}
                  {item.label ? `${item.label} · ` : ''}
                  {centsToEuroLabel(item.amountCents)}
                </Text>
              ))}
            </View>
          ) : null}
          {calculation.netCents != null ? (
            <Text style={styles.net}>
              Net · {centsToEuroLabel(calculation.netCents)}
            </Text>
          ) : null}
          {calculation.summary ? (
            <Text style={styles.summary}>{calculation.summary}</Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    padding: 12,
    gap: 8,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  pressed: {
    opacity: 0.7,
  },
  title: {
    flex: 1,
    fontSize: 15,
    fontWeight: '700',
    color: colors.text,
  },
  body: {
    gap: 4,
  },
  row: {
    fontSize: 13,
    lineHeight: 18,
    color: colors.text,
  },
  withholdings: {
    gap: 2,
    marginTop: 4,
  },
  withholding: {
    fontSize: 12,
    lineHeight: 17,
    color: colors.textMuted,
    paddingLeft: 8,
  },
  net: {
    marginTop: 4,
    fontSize: 14,
    fontWeight: '700',
    color: colors.iconRemboursements,
  },
  summary: {
    fontSize: 12,
    lineHeight: 17,
    color: colors.textMuted,
  },
});
