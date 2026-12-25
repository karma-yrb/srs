import { Pressable, StyleSheet, Text, View } from 'react-native';
import { NavIcon, type NavIconName } from '@/components/ui/NavIcon';
import { useLayoutMode } from '@/hooks/useLayoutMode';
import { colors } from '@/theme/colors';

export type ExclusiveSwitchOption<T extends string> = {
  value: T;
  label: string;
  /** Couleur d’illumination (icône + texte sélectionnés). */
  tint?: string;
  /** Fond pastel sélectionné — même style que le menu. */
  soft?: string;
  /** Icône menu (soins / remboursements / banque…). */
  icon?: NavIconName;
};

type ExclusiveSwitchProps<T extends string> = {
  label: string;
  options: ExclusiveSwitchOption<T>[];
  value: T;
  onChange: (value: T) => void;
};

/**
 * Interrupteur exclusif — un seul choix actif.
 * Illumination pastel + icônes comme le menu ; 1 ligne desktop, stack mobile
 * dès qu’il y a plus de 2 options.
 */
export function ExclusiveSwitch<T extends string>({
  label,
  options,
  value,
  onChange,
}: ExclusiveSwitchProps<T>) {
  const { isWide } = useLayoutMode();
  const stackVertical = !isWide && options.length > 2;

  return (
    <View style={styles.wrap}>
      <Text style={styles.label}>{label}</Text>
      <View
        style={[styles.track, stackVertical && styles.trackStack]}
        accessibilityRole="radiogroup"
      >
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
              style={({ pressed }) => [
                styles.option,
                stackVertical ? styles.optionStack : styles.optionRow,
                selected
                  ? {
                      backgroundColor: soft,
                      borderColor: tint,
                    }
                  : styles.optionIdle,
                pressed && !selected && styles.optionPressed,
                pressed && selected && { opacity: 0.92 },
              ]}
            >
              {option.icon ? (
                <NavIcon
                  name={option.icon}
                  focused={selected}
                  size="side"
                  // Pastille blanche sur fond soft = même « halo » lisible que le menu.
                  badgeBackground={selected ? colors.surface : undefined}
                />
              ) : null}
              <Text
                style={[
                  styles.optionLabel,
                  stackVertical && styles.optionLabelStack,
                  selected ? styles.optionLabelSelected : styles.optionLabelIdle,
                ]}
                numberOfLines={1}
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
    flexWrap: 'nowrap',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    padding: 4,
    gap: 4,
  },
  trackStack: {
    flexDirection: 'column',
    flexWrap: 'nowrap',
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: 10,
    borderWidth: 2,
    minHeight: 44,
  },
  optionRow: {
    flex: 1,
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 0,
    justifyContent: 'center',
    minWidth: 0,
  },
  optionStack: {
    width: '100%',
    justifyContent: 'flex-start',
  },
  optionIdle: {
    backgroundColor: 'transparent',
    borderColor: 'transparent',
  },
  optionPressed: {
    backgroundColor: 'rgba(31, 138, 114, 0.08)',
  },
  optionLabel: {
    fontSize: 13,
    textAlign: 'center',
  },
  optionLabelStack: {
    textAlign: 'left',
    flex: 1,
  },
  optionLabelSelected: {
    // Texte foncé (comme libellés menu) ; la couleur vient de l’icône + soft.
    color: colors.text,
    fontWeight: '700',
  },
  optionLabelIdle: {
    color: colors.textMuted,
    fontWeight: '600',
  },
});
