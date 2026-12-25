import { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SelectMark } from '@/components/ui/SelectMark';
import type { CareAmountTone } from '@/display/careAmountDisplay';
import { colors } from '@/theme/colors';

type InfoCardProps = {
  title: string;
  /** Date d’opération, toujours visible (non tronquée) avant la meta. */
  date?: string;
  meta?: string;
  amount?: string;
  /** Style du montant (ex. versé annoncé / payé non renseigné). */
  amountTone?: CareAmountTone;
  badge?: string;
  badgeTone?:
    | 'default'
    | 'warning'
    | 'success'
    | 'cpam'
    | 'mutuelle'
    | 'banque'
    | 'soins';
  /** Couleur du montant (étape du parcours). */
  amountColor?: string;
  /** Actions collées sur la ligne titre/date/source (ou titre si pas de meta). */
  actions?: ReactNode;
  onPress?: () => void;
  /** Mode sélection multiple : case à cocher + surbrillance. */
  selectable?: boolean;
  selected?: boolean;
  onToggleSelect?: () => void;
  children?: ReactNode;
};

export function InfoCard({
  title,
  date,
  meta,
  amount,
  amountTone = 'paid',
  badge,
  badgeTone = 'default',
  amountColor,
  actions,
  onPress,
  selectable = false,
  selected = false,
  onToggleSelect,
  children,
}: InfoCardProps) {
  const showMetaRow =
    Boolean(date) || Boolean(meta) || (Boolean(actions) && !selectable);
  const isWarningBadge = badgeTone === 'warning';
  const badgePalette =
    badgeTone === 'cpam'
      ? { bg: colors.iconRemboursementsSoft, fg: colors.iconRemboursements }
      : badgeTone === 'mutuelle'
        ? { bg: colors.iconMutuelleSoft, fg: colors.iconMutuelle }
        : badgeTone === 'banque'
          ? { bg: colors.iconBanqueSoft, fg: colors.iconBanque }
          : badgeTone === 'soins'
            ? { bg: colors.iconSoinsSoft, fg: colors.iconSoins }
            : badgeTone === 'success'
              ? { bg: colors.successSoft, fg: colors.success }
              : null;
  const pressHandler = selectable ? onToggleSelect : onPress;

  const body = (
    <View style={styles.body}>
      <View style={styles.header}>
        <Text style={styles.title} numberOfLines={2}>
          {title}
        </Text>
        {amount ? (
          <Text
            style={[
              styles.amount,
              amountColor ? { color: amountColor } : null,
              amountTone === 'announced' && styles.amountAnnounced,
              amountTone === 'missing' && styles.amountMissing,
            ]}
            numberOfLines={amountTone === 'paid' ? 1 : 3}
          >
            {amount}
          </Text>
        ) : null}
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
          {!selectable ? actions : null}
        </View>
      ) : null}
      {badge ? (
        <View
          style={[
            styles.badge,
            isWarningBadge && styles.badgeWarning,
            badgePalette ? { backgroundColor: badgePalette.bg } : null,
          ]}
        >
          <Text
            style={[
              styles.badgeText,
              isWarningBadge && styles.badgeWarningText,
              badgePalette ? { color: badgePalette.fg } : null,
            ]}
          >
            {badge}
          </Text>
        </View>
      ) : null}
      {!selectable ? children : null}
    </View>
  );

  const content = (
    <View style={[styles.row, selectable && styles.rowSelectable]}>
      {selectable ? <SelectMark selected={selected} /> : null}
      {body}
    </View>
  );

  const cardStyle = [
    styles.card,
    selectable && selected && styles.cardSelected,
  ];

  if (pressHandler) {
    return (
      <Pressable
        accessibilityRole={selectable ? 'checkbox' : 'button'}
        accessibilityState={selectable ? { checked: selected } : undefined}
        onPress={pressHandler}
        style={({ pressed }) => [...cardStyle, pressed && styles.pressed]}
      >
        {content}
      </Pressable>
    );
  }

  return <View style={cardStyle}>{content}</View>;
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
  cardSelected: {
    borderColor: colors.accent,
    backgroundColor: colors.accentSoft,
  },
  row: {
    gap: 8,
  },
  rowSelectable: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  body: {
    flex: 1,
    minWidth: 0,
    gap: 8,
  },
  pressed: {
    opacity: 0.92,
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
    flexShrink: 1,
    maxWidth: '48%',
    textAlign: 'right',
  },
  amountAnnounced: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textMuted,
    lineHeight: 16,
  },
  amountMissing: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textMuted,
    fontStyle: 'italic',
    lineHeight: 16,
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
