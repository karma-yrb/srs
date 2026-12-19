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
        D’abord le total de versement Ameli (montant égal, date bancaire égale
        ou postérieure), sinon le relevé déjà importé, un soin déjà saisi, ou un
        libellé probable. Vous confirmez : rien n’est lié tout seul. Un écart de
        montant est signalé, sans rattachement.
      </Text>
      {suggestions.map((item, index) => {
        const confirmable =
          item.confirmable !== false && item.kind !== 'cpam_ecart';
        const body = (
          <>
            <Text style={styles.kind}>
              {item.kind === 'cpam_line'
                ? 'Relevé CPAM'
                : item.kind === 'cpam_total'
                  ? 'Total de versement'
                  : item.kind === 'cpam_ecart'
                    ? 'Écart à vérifier'
                    : item.kind === 'care_heuristic'
                      ? 'Soin (heuristique)'
                      : 'Libellé probable'}
            </Text>
            <Text style={styles.title}>{item.title}</Text>
            <Text style={styles.detail}>{item.detail}</Text>
          </>
        );
        if (!confirmable) {
          return (
            <View
              key={`${item.kind}-${item.title}-${index}`}
              style={[styles.card, styles.ecartCard]}
            >
              {body}
            </View>
          );
        }
        return (
          <Pressable
            key={`${item.kind}-${item.title}-${index}`}
            style={styles.card}
            onPress={() => onConfirm(item)}
            accessibilityRole="button"
          >
            {body}
          </Pressable>
        );
      })}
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
  ecartCard: {
    backgroundColor: colors.warningSoft,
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
