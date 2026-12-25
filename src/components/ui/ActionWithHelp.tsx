import Ionicons from '@expo/vector-icons/Ionicons';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors } from '@/theme/colors';

type ActionWithHelpProps = {
  /** Bouton d’action (ex. PrimaryButton). */
  children: ReactNode;
  /** Courte explication sous le bouton. */
  hint: string;
  /** Titre du modal d’aide (si `onInfoPress` fourni). */
  infoAccessibilityLabel?: string;
  /** Ouvre le modal d’aide détaillée. */
  onInfoPress?: () => void;
};

/**
 * Action + ligne d’aide courte, avec icône (i) optionnelle pour le détail.
 */
export function ActionWithHelp({
  children,
  hint,
  infoAccessibilityLabel = 'Aide sur cette action',
  onInfoPress,
}: ActionWithHelpProps) {
  return (
    <View style={styles.block}>
      <View style={styles.row}>
        <View style={styles.buttonSlot}>{children}</View>
        {onInfoPress ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={infoAccessibilityLabel}
            onPress={onInfoPress}
            hitSlop={8}
            style={({ pressed }) => [
              styles.infoButton,
              pressed && styles.pressed,
            ]}
          >
            <Ionicons
              name="information-circle-outline"
              size={22}
              color={colors.accent}
            />
          </Pressable>
        ) : null}
      </View>
      <Text style={styles.hint}>{hint}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  block: {
    gap: 4,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  buttonSlot: {
    flex: 1,
  },
  infoButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: colors.border,
  },
  pressed: {
    opacity: 0.75,
  },
  hint: {
    fontSize: 12,
    lineHeight: 17,
    color: colors.textMuted,
    paddingHorizontal: 2,
  },
});
