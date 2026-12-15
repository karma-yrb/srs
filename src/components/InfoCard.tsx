import { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors } from '@/theme/colors';

type InfoCardProps = {
  title: string;
  meta?: string;
  amount?: string;
  badge?: string;
  /** Actions collées sur la ligne meta/source (ou titre si pas de meta). */
  actions?: ReactNode;
  children?: ReactNode;
};

export function InfoCard({
  title,
  meta,
  amount,
  badge,
  actions,
  children,
}: InfoCardProps) {
  const showMetaRow = Boolean(meta) || Boolean(actions);

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <Text style={styles.title} numberOfLines={2}>
          {title}
        </Text>
        {amount ? <Text style={styles.amount}>{amount}</Text> : null}
      </View>
      {showMetaRow ? (
        <View style={styles.metaRow}>
          {meta ? (
            <Text style={styles.meta} numberOfLines={1}>
              {meta}
            </Text>
          ) : (
            <View style={styles.metaSpacer} />
          )}
          {actions}
        </View>
      ) : null}
      {badge ? (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{badge}</Text>
        </View>
      ) : null}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 16,
    padding: 16,
    gap: 8,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  title: {
    flex: 1,
    minWidth: 0,
    fontSize: 16,
    fontWeight: '600',
    color: colors.text,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    // Pas de wrap : la meta tronque, les actions restent sur la même ligne.
    flexWrap: 'nowrap',
  },
  meta: {
    flex: 1,
    minWidth: 0,
    fontSize: 13,
    color: colors.textMuted,
  },
  metaSpacer: {
    flex: 1,
    minWidth: 0,
  },
  amount: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.accent,
    flexShrink: 0,
  },
  badge: {
    alignSelf: 'flex-start',
    backgroundColor: colors.accentSoft,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  badgeText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.accent,
  },
});
