import { Pressable, StyleSheet, Text, View } from 'react-native';
import { MoreSuggestionsToggle } from '@/components/preuves/MoreSuggestionsToggle';
import { SUGGESTION_PROBABILITY_LABELS } from '@/domain/rapprochement/matchBankTransfer';
import type { PaymentReferenceMatch } from '@/domain/rapprochement/matchPaymentReference';
import { colors } from '@/theme/colors';

type PaymentReferenceHintProps = {
  matches: PaymentReferenceMatch[];
  onUse: (match: PaymentReferenceMatch) => void;
};

/**
 * Acte CPAM « réglé au destinataire » qui explique un débit plus faible
 * que l’acte. Rien ne s’affiche quand aucun acte n’est proche.
 */
export function PaymentReferenceHint({ matches, onUse }: PaymentReferenceHintProps) {
  if (matches.length === 0) {
    return null;
  }
  const [best, ...others] = matches;
  return (
    <View style={styles.wrap}>
      {renderMatch(best, 0)}
      <MoreSuggestionsToggle count={others.length} label="Autres actes du relevé CPAM">
        {others.map((match, index) => renderMatch(match, index + 1))}
      </MoreSuggestionsToggle>
    </View>
  );

  function renderMatch(match: PaymentReferenceMatch, index: number) {
    return (
      <Pressable
        key={`${match.act.date}-${match.act.paidCents}-${index}`}
        onPress={() => onUse(match)}
        accessibilityRole="button"
        style={({ pressed }) => [
          styles.card,
          match.probability === 'faible' && styles.weakCard,
          pressed && styles.pressed,
        ]}
      >
        <Text style={styles.kind}>
          Acte CPAM · {SUGGESTION_PROBABILITY_LABELS[match.probability]}
        </Text>
        <Text style={styles.title}>{match.title}</Text>
        <Text style={styles.detail}>{match.detail}</Text>
      </Pressable>
    );
  }
}

const styles = StyleSheet.create({
  wrap: {
    gap: 8,
  },
  card: {
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    padding: 12,
    gap: 3,
  },
  weakCard: {
    backgroundColor: colors.surface,
    borderStyle: 'dashed',
  },
  pressed: {
    opacity: 0.75,
  },
  kind: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.accent,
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
