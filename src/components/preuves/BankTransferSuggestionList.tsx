import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { BankTransferSuggestion } from '@/domain/matchBankTransfer';
import { colors } from '@/theme/colors';

type BankTransferSuggestionListProps = {
  suggestions: BankTransferSuggestion[];
  onConfirm: (suggestion: BankTransferSuggestion) => void;
};

/**
 * Suggestions de rattachement virement CPAM — choix humain, jamais d’auto-lien.
 */
export function BankTransferSuggestionList({
  suggestions,
  onConfirm,
}: BankTransferSuggestionListProps) {
  if (suggestions.length === 0) {
    return null;
  }

  return (
    <View style={styles.wrap}>
      <Text style={styles.heading}>Suggestions de rattachement</Text>
      <Text style={styles.hint}>
        D’abord le relevé CPAM déjà importé, sinon un soin déjà saisi, sinon un
        libellé probable. Un virement peut regrouper plusieurs actes : vous
        confirmez, rien n’est lié tout seul.
      </Text>
      {suggestions.map((item, index) => (
        <Pressable
          key={`${item.kind}-${item.title}-${index}`}
          style={styles.card}
          onPress={() => onConfirm(item)}
          accessibilityRole="button"
        >
          <Text style={styles.kind}>
            {item.kind === 'cpam_line'
              ? 'Relevé CPAM'
              : item.kind === 'cpam_total'
                ? 'Total CPAM'
                : item.kind === 'care_heuristic'
                  ? 'Soin (heuristique)'
                  : 'Libellé probable'}
          </Text>
          <Text style={styles.title}>{item.title}</Text>
          <Text style={styles.detail}>{item.detail}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 8,
  },
  heading: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.iconBanque,
  },
  hint: {
    fontSize: 12,
    lineHeight: 17,
    color: colors.textMuted,
  },
  card: {
    backgroundColor: colors.iconBanqueSoft,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    padding: 14,
    gap: 4,
  },
  kind: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.iconBanque,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  title: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.text,
  },
  detail: {
    fontSize: 13,
    lineHeight: 18,
    color: colors.textMuted,
  },
});
