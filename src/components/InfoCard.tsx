import { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors } from '@/theme/colors';

type InfoCardProps = {
  title: string;
  meta?: string;
  amount?: string;
  badge?: string;
  /** Actions collées sur la ligne meta (ou titre si pas de meta). */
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
  return (
    <View style={styles.card}>
      <View style={styles.row}>
        <View style={styles.main}>
          <View style={styles.titleRow}>
            <Text style={styles.title}>{title}</Text>
            {!meta && actions ? actions : null}
          </View>
          {meta ? (
            <View style={styles.metaRow}>
              <Text style={styles.meta}>{meta}</Text>
              {actions}
            </View>
          ) : null}
        </View>
        {amount ? <Text style={styles.amount}>{amount}</Text> : null}
      </View>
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
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
  },
  main: {
    flex: 1,
    gap: 4,
    minWidth: 0,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  title: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.text,
    flexShrink: 1,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  meta: {
    fontSize: 13,
    color: colors.textMuted,
    flexShrink: 1,
  },
  amount: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.accent,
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
