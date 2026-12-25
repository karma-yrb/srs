import Ionicons from '@expo/vector-icons/Ionicons';
import { type ReactNode, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors } from '@/theme/colors';
import { loadJson, saveJson } from '@/utils/persist';

type CollapsibleSectionProps = {
  title: string;
  /** Clé localStorage pour mémoriser plié / déplié (web / PWA). */
  storageKey: string;
  /** Compteur affiché à droite du titre (ex. nombre d’éléments). */
  count?: number;
  /** État initial si aucune préférence enregistrée. */
  defaultExpanded?: boolean;
  children: ReactNode;
};

/**
 * Section repliable : en-tête cliquable, contenu conditionnel,
 * préférence mémorisée via localStorage quand disponible.
 *
 * Les clés `srs.ui.*` sont des préférences **appareil** (hors snapshot
 * `srs.v1` / sync Supabase) — ne pas les fusionner dans AppSnapshot.
 */
export function CollapsibleSection({
  title,
  storageKey,
  count,
  defaultExpanded = true,
  children,
}: CollapsibleSectionProps) {
  const [expanded, setExpanded] = useState(() =>
    loadJson<boolean>(storageKey, defaultExpanded),
  );

  function toggle() {
    setExpanded((prev) => {
      const next = !prev;
      saveJson(storageKey, next);
      return next;
    });
  }

  const countLabel = count != null ? `, ${count}` : '';

  return (
    <View style={styles.wrap}>
      <Pressable
        onPress={toggle}
        style={({ pressed }) => [styles.header, pressed && styles.headerPressed]}
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        accessibilityLabel={`${title}${countLabel}. ${
          expanded ? 'Replier' : 'Déplier'
        }`}
      >
        <Text style={styles.title}>{title}</Text>
        {count != null ? (
          <View style={styles.countChip}>
            <Text style={styles.countText}>{count}</Text>
          </View>
        ) : null}
        <Ionicons
          name={expanded ? 'chevron-down' : 'chevron-forward'}
          size={18}
          color={colors.textMuted}
        />
      </Pressable>
      {expanded ? <View style={styles.body}>{children}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 10,
  },
  header: {
    marginTop: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 4,
  },
  headerPressed: {
    opacity: 0.7,
  },
  title: {
    flex: 1,
    fontSize: 16,
    fontWeight: '700',
    color: colors.text,
  },
  countChip: {
    minWidth: 24,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: colors.accentSoft,
    alignItems: 'center',
  },
  countText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.accent,
  },
  body: {
    gap: 10,
  },
});
