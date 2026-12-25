import { Link } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { beneficiaryDisplayName } from '@/domain/beneficiaire/beneficiary';
import { useProofStore } from '@/state/ProofStore';
import { colors } from '@/theme/colors';

type ActiveBeneficiaryPickerProps = {
  /** Affiche le lien « Gérer les profils ». */
  showManageLink?: boolean;
};

/**
 * Sélecteur du bénéficiaire actif (chips) — visible à l’ouverture / dans l’UI.
 */
export function ActiveBeneficiaryPicker({
  showManageLink = true,
}: ActiveBeneficiaryPickerProps) {
  const {
    beneficiaries,
    activeBeneficiaryId,
    setActiveBeneficiaryId,
  } = useProofStore();

  return (
    <View style={styles.wrap}>
      <View style={styles.headerRow}>
        <Text style={styles.label}>Bénéficiaire actif</Text>
        {showManageLink ? (
          <Link href="/profils" asChild>
            <Pressable hitSlop={8}>
              <Text style={styles.manage}>Gérer</Text>
            </Pressable>
          </Link>
        ) : null}
      </View>
      <View style={styles.chips}>
        {beneficiaries.map((item) => {
          const selected = item.id === activeBeneficiaryId;
          return (
            <Pressable
              key={item.id}
              onPress={() => setActiveBeneficiaryId(item.id)}
              style={[styles.chip, selected && styles.chipSelected]}
            >
              <Text
                style={[styles.chipText, selected && styles.chipTextSelected]}
              >
                {beneficiaryDisplayName(item)}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 8,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    padding: 12,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  label: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textMuted,
  },
  manage: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.edit,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceMuted,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  chipSelected: {
    borderColor: colors.accent,
    backgroundColor: colors.accentSoft,
  },
  chipText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textMuted,
  },
  chipTextSelected: {
    color: colors.accent,
  },
});
