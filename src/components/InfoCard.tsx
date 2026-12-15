import { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors } from '@/theme/colors';

type InfoCardProps = {
  title: string;
  /** Date d’opération, toujours visible (non tronquée) avant la meta. */
  date?: string;
  meta?: string;
  amount?: string;
  badge?: string;
  badgeTone?: 'default' | 'warning';
  /** Actions collées sur la ligne titre/date/source (ou titre si pas de meta). */
  actions?: ReactNode;
  children?: ReactNode;
};

export function InfoCard({
  title,
  date,
  meta,
  amount,
  badge,
  badgeTone = 'default',
  actions,
  children,
}: InfoCardProps) {
  const showMetaRow = Boolean(date) || Boolean(meta) || Boolean(actions);
  const isWarningBadge = badgeTone === 'warning';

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
          {date ? (
            <Text style={styles.date} numberOfLines={1}>
              {date}
            </Text>
          ) : null}
          {meta ? (
            <Text style={styles.meta} numberOfLines={1}>
              {date ? `· ${meta}` : meta}
            </Text>
          ) : date || actions ? (
            <View style={styles.metaSpacer} />
          ) : null}
          {actions}
        </View>
      ) : null}
      {badge ? (
        <View style={[styles.badge, isWarningBadge && styles.badgeWarning]}>
          <Text
            style={[
              styles.badgeText,
              isWarningBadge && styles.badgeWarningText,
            ]}
          >
            {badge}
          </Text>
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
    gap: 6,
    // Pas de wrap : la date reste entière, la meta tronque, les actions restent.
    flexWrap: 'nowrap',
  },
  date: {
    flexShrink: 0,
    fontSize: 13,
    fontWeight: '700',
    color: colors.text,
    letterSpacing: 0.2,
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
  badgeWarning: {
    backgroundColor: colors.warningSoft,
  },
  badgeText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.accent,
  },
  badgeWarningText: {
    color: colors.warning,
  },
});
