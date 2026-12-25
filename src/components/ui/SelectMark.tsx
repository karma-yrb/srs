import Ionicons from '@expo/vector-icons/Ionicons';
import { StyleSheet, View } from 'react-native';
import { colors } from '@/theme/colors';

type SelectMarkProps = {
  selected: boolean;
};

/** Case à cocher visuelle (le parent gère le press). */
export function SelectMark({ selected }: SelectMarkProps) {
  return (
    <View
      style={[styles.box, selected && styles.boxSelected]}
      accessibilityElementsHidden
      importantForAccessibility="no"
    >
      {selected ? (
        <Ionicons name="checkmark" size={14} color={colors.accent} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  boxSelected: {
    borderColor: colors.accent,
    backgroundColor: colors.accentSoft,
  },
});
