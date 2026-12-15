import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { EntityActions } from '@/components/EntityActions';
import { FieldEditor } from '@/components/FieldEditor';
import { PrimaryButton } from '@/components/PrimaryButton';
import { Screen } from '@/components/Screen';
import { SyncAccountPanel } from '@/components/SyncAccountPanel';
import { beneficiaryDisplayName } from '@/domain/beneficiary';
import { useConfirm } from '@/state/ConfirmDialog';
import { useProofStore } from '@/state/ProofStore';
import { colors } from '@/theme/colors';

export default function ProfilsScreen() {
  const {
    beneficiaries,
    activeBeneficiaryId,
    setActiveBeneficiaryId,
    addBeneficiary,
    updateBeneficiary,
    deleteBeneficiary,
  } = useProofStore();
  const confirm = useConfirm();

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function resetForm() {
    setFirstName('');
    setLastName('');
    setEditingId(null);
    setError(null);
  }

  function startEdit(id: string) {
    const target = beneficiaries.find((item) => item.id === id);
    if (!target) {
      return;
    }
    setEditingId(id);
    setFirstName(target.firstName);
    setLastName(target.lastName);
    setError(null);
  }

  function save() {
    const first = firstName.trim();
    const last = lastName.trim();
    if (!first || !last) {
      setError('Prénom et nom sont obligatoires.');
      return;
    }
    if (editingId) {
      updateBeneficiary(editingId, { firstName: first, lastName: last });
    } else {
      addBeneficiary({ firstName: first, lastName: last });
    }
    resetForm();
  }

  return (
    <Screen
      title="Profils bénéficiaires"
      subtitle="Enregistrez plusieurs prénoms / noms. Le bénéficiaire actif filtre l’import et les listes."
    >
      <View style={styles.form}>
        <Text style={styles.formTitle}>
          {editingId ? 'Modifier le profil' : 'Nouveau profil'}
        </Text>
        <FieldEditor
          label="Prénom"
          value={firstName}
          onChangeText={setFirstName}
          placeholder="Camille"
        />
        <FieldEditor
          label="Nom"
          value={lastName}
          onChangeText={setLastName}
          placeholder="Dupont"
        />
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <PrimaryButton
          label={editingId ? 'Enregistrer' : 'Ajouter'}
          onPress={save}
        />
        {editingId ? (
          <PrimaryButton
            label="Annuler"
            variant="secondary"
            onPress={resetForm}
          />
        ) : null}
      </View>

      <Text style={styles.section}>Profils enregistrés</Text>
      {beneficiaries.map((item) => {
        const active = item.id === activeBeneficiaryId;
        return (
          <View
            key={item.id}
            style={[styles.row, active && styles.rowActive]}
          >
            <Pressable
              style={styles.rowMain}
              onPress={() => setActiveBeneficiaryId(item.id)}
            >
              <Text style={styles.rowTitle}>
                {beneficiaryDisplayName(item)}
              </Text>
              <Text style={styles.rowMeta}>
                {active ? 'Actif — utilisé pour l’import' : 'Toucher pour activer'}
              </Text>
            </Pressable>
            <EntityActions
              onEdit={() => startEdit(item.id)}
              onDelete={() => {
                if (beneficiaries.length <= 1) {
                  setError('Conservez au moins un profil.');
                  return;
                }
                void confirm({
                  title: 'Supprimer ce profil ?',
                  message: `« ${beneficiaryDisplayName(item)} » sera retiré. Les soins déjà créés restent (id inchangé).`,
                  tone: 'danger',
                  confirmLabel: 'Supprimer',
                }).then((ok) => {
                  if (ok) {
                    deleteBeneficiary(item.id);
                  }
                });
              }}
            />
          </View>
        );
      })}

      <SyncAccountPanel />

      <PrimaryButton
        label="Retour"
        variant="secondary"
        onPress={() => router.back()}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  form: {
    gap: 10,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    padding: 14,
  },
  formTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.text,
  },
  error: {
    fontSize: 13,
    color: colors.danger,
  },
  section: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.text,
    marginTop: 4,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  rowActive: {
    borderColor: colors.accent,
    backgroundColor: colors.accentSoft,
  },
  rowMain: {
    flex: 1,
    gap: 2,
  },
  rowTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.text,
  },
  rowMeta: {
    fontSize: 12,
    color: colors.textMuted,
  },
});
