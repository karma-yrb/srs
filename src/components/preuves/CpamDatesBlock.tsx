import { StyleSheet, Text, View } from 'react-native';
import {
  formatCpamDateRows,
  type CpamScreenDates,
} from '@/display/cpamScreenDisplay';
import { colors } from '@/theme/colors';

type Props = {
  dates: CpamScreenDates;
};

/** Trois dates distinctes, seulement celles qui existent. */
export function CpamDatesBlock({ dates }: Props) {
  const rows = formatCpamDateRows(dates);
  if (rows.length === 0) {
    return null;
  }
  return (
    <View style={styles.wrap}>
      {rows.map((row) => (
        <Text key={row.label} style={styles.row}>
          <Text style={styles.label}>{row.label} · </Text>
          {row.value}
        </Text>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 2,
  },
  row: {
    fontSize: 13,
    lineHeight: 18,
    color: colors.text,
  },
  label: {
    fontWeight: '600',
    color: colors.textMuted,
  },
});
