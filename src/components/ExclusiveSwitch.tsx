import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors } from '@/theme/colors';

export type ExclusiveSwitchOption<T extends string> = {
  value: T;
  label: string;
  /** Couleur pleine quand sélectionné (alignée menu parcours). */
  tint?: string;
  /** Conservé pour compat appelants ; sélection = tint plein. */
  soft?: string;
};

type ExclusiveSwitchProps<T extends string> = {
  label: string;
  options: ExclusiveSwitchOption<T>[];
  value: T;
  onChange: (value: T) => void;
};

/** Luminance relative sRGB (0–1) pour choisir texte clair/foncé. */
function relativeLuminance(hex: string): number {
  const raw = hex.replace('#', '');
  if (raw.length !== 6) {
    return 0;
  }
  const channel = (i: number) => {
    const c = Number.parseInt(raw.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(0) + 0.7152 * channel(2) + 0.0722 * channel(4);
}

function contrastInk(tint: string): { text: string; badgeBg: string } {
  // Seuil ~0.45 : ambre clair → encre foncée ; teintes menu → blanc.
  if (relativeLuminance(tint) > 0.45) {
    return { text: colors.text, badgeBg: colors.surface };
  }
  return { text: '#FFFFFF', badgeBg: '#FFFFFF' };
}

/**
 * Interrupteur exclusif — un seul choix actif.
 * État sélectionné : pastille pleine teintée + check (très lisible).
 */
export function ExclusiveSwitch<T extends string>({
  label,
  options,
  value,
  onChange,
}: ExclusiveSwitchProps<T>) {
  const preferSingleRow = options.length <= 4;

  return (
    <View style={styles.wrap}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.track} accessibilityRole="radiogroup">
        {options.map((option) => {
          const selected = option.value === value;
          const tint = option.tint ?? colors.accent;
          const ink = contrastInk(tint);
          return (
            <Pressable
              key={option.value}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              onPress={() => onChange(option.value)}
              style={({ pressed }) => [
                styles.option,
                preferSingleRow && styles.optionCompact,
                selected
                  ? {
                      backgroundColor: tint,
                      borderColor: tint,
                      shadowColor: tint,
                      shadowOpacity: 0.3,
                      shadowRadius: 5,
                      shadowOffset: { width: 0, height: 2 },
                      elevation: 3,
                      opacity: pressed ? 0.92 : 1,
                    }
                  : [
                      styles.optionIdle,
                      pressed && styles.optionPressed,
                    ],
              ]}
            >
              {selected ? (
                <View
                  style={[styles.checkBadge, { backgroundColor: ink.badgeBg }]}
                >
                  <Ionicons name="checkmark" size={12} color={tint} />
                </View>
              ) : (
                <View style={styles.idleDot} />
              )}
              <Text
                style={[
                  styles.optionLabel,
                  selected
                    ? { color: ink.text, fontWeight: '800' }
                    : styles.optionLabelIdle,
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
    flexWrap: 'wrap',
    backgroundColor: '#E8EFED',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    padding: 4,
    gap: 4,
  },
  option: {
    flexGrow: 1,
    flexBasis: '40%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    paddingHorizontal: 10,
    borderRadius: 10,
    borderWidth: 1.5,
    minHeight: 44,
  },
  /** 2–4 choix : tenter une rangée type interrupteur. */
  optionCompact: {
    flexBasis: 0,
    minWidth: 108,
  },
  optionIdle: {
    backgroundColor: 'transparent',
    borderColor: 'transparent',
  },
  optionPressed: {
    backgroundColor: 'rgba(15, 107, 92, 0.08)',
  },
  checkBadge: {
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  idleDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#C5D2CE',
  },
  optionLabel: {
    fontSize: 13,
    textAlign: 'center',
  },
  optionLabelIdle: {
    color: colors.textMuted,
    fontWeight: '600',
  },
});
