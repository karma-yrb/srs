import Ionicons from '@expo/vector-icons/Ionicons';
import { type ReactNode, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors } from '@/theme/colors';

type MoreSuggestionsToggleProps = {
  count: number;
  label?: string;
  children: ReactNode;
};

/** Pistes moins probables, repliées par défaut pour ne pas encombrer la relecture. */
export function MoreSuggestionsToggle({
  count,
  label = 'Autres pistes, moins probables',
  children,
}: MoreSuggestionsToggleProps) {
  const [expanded, setExpanded] = useState(false);
  if (count <= 0) {
    return null;
  }
  return (
    <View style={styles.wrap}>
      <Pressable
        onPress={() => setExpanded((prev) => !prev)}
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        style={({ pressed }) => [styles.toggle, pressed && styles.pressed]}
      >
        <Ionicons
          name={expanded ? 'chevron-down' : 'chevron-forward'}
          size={16}
          color={colors.textMuted}
        />
        <Text style={styles.toggleText}>
          {label} ({count})
        </Text>
      </Pressable>
      {expanded ? <View style={styles.body}>{children}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 8,
  },
  toggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 6,
  },
  pressed: {
    opacity: 0.7,
  },
  toggleText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textMuted,
  },
  body: {
    gap: 8,
  },
});
