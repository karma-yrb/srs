import { StyleSheet, Text, View } from 'react-native';
import { colors } from '@/theme/colors';

type CountChipProps = {
  count: number;
  /** Libellé optionnel après le chiffre (ex. « soin(s) »). */
  label?: string;
};

/** Pastille compacte pour afficher le nombre d’éléments d’une liste. */
export function CountChip({ count, label }: CountChipProps) {
  return (
    <View style={styles.chip} accessibilityLabel={`${count}${label ? ` ${label}` : ''}`}>
      <Text style={styles.text}>
        {count}
        {label ? ` ${label}` : ''}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  chip: {
    alignSelf: 'flex-start',
    minWidth: 28,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: colors.accentSoft,
  },
  text: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.accent,
  },
});
