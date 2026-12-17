import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors } from '@/theme/colors';

export type ExclusiveSwitchOption<T extends string> = {
  value: T;
  label: string;
  /** Couleur du texte / bord quand sélectionné (ex. couleurs menu parcours). */
  tint?: string;
  /** Fond soft quand sélectionné. */
  soft?: string;
};

type ExclusiveSwitchProps<T extends string> = {
  label: string;
  options: ExclusiveSwitchOption<T>[];
  value: T;
  onChange: (value: T) => void;
};

/** Interrupteur exclusif — un seul choix actif, style switch clair. */
export function ExclusiveSwitch<T extends string>({
  label,
  options,
  value,
  onChange,
}: ExclusiveSwitchProps<T>) {
  return (
    <View style={styles.wrap}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.track} accessibilityRole="radiogroup">
        {options.map((option) => {
          const selected = option.value === value;
          const tint = option.tint ?? colors.accent;
          const soft = option.soft ?? colors.accentSoft;
          return (
            <Pressable
              key={option.value}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              onPress={() => onChange(option.value)}
              style={[
                styles.option,
                selected && {
                  backgroundColor: soft,
                  borderWidth: 1,
                  borderColor: tint,
                },
              ]}
            >
              <Text
                style={[
                  styles.optionLabel,
                  selected && { color: tint, fontWeight: '700' },
                ]}
              >
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 8,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textMuted,
  },
  track: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    padding: 3,
    gap: 3,
  },
  option: {
    flexGrow: 1,
    flexBasis: '40%',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderRadius: 9,
  },
  optionLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textMuted,
    textAlign: 'center',
  },
});
