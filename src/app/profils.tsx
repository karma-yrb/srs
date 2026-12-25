import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { EntityActions } from '@/components/ui/EntityActions';
import { FieldEditor } from '@/components/ui/FieldEditor';
import { ListToolbar } from '@/components/ui/ListToolbar';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { Screen } from '@/components/ui/Screen';
import { SelectMark } from '@/components/ui/SelectMark';
import { SyncAccountPanel } from '@/components/ui/SyncAccountPanel';
import { beneficiaryDisplayName } from '@/domain/beneficiaire/beneficiary';
import {
  canPurgeExceptExpenses,
  careHasStep1Payment,
} from '@/domain/preuves/purgeExceptExpenses';
import { useListSelection } from '@/hooks/useListSelection';
import { confirmDelete, useConfirm } from '@/state/ConfirmDialog';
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
    deleteBeneficiaries,
    careExpenses,
    cpamReimbursements,
    mutualReimbursements,
    bankTransfers,
    batches,
    lines,
    purgeExceptExpenses,
    pushSnapshotNow,
  } = useProofStore();
  const confirm = useConfirm();

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const beneficiaryIds = useMemo(
    () => beneficiaries.map((item) => item.id),
    [beneficiaries],
  );
  const selection = useListSelection(beneficiaryIds);
  const canPurgeOutsideExpenses = canPurgeExceptExpenses({
    careExpenses,
    cpamReimbursements,
    mutualReimbursements,
    bankTransfers,
    batches,
    lines,
  });
  const step1PaymentCount = careExpenses.filter((care) =>
    careHasStep1Payment(care, lines),
  ).length;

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
      <ListToolbar
        total={beneficiaries.length}
        itemLabel="profil(s)"
        selectionActive={selection.active}
        selectedCount={selection.selectedCount}
        allSelected={selection.allSelected}
        onEnterSelection={selection.enter}
        onExitSelection={selection.exit}
        onSelectAll={selection.selectAll}
        onClearSelection={selection.clear}
        onDeleteSelected={() => {
          const count = selection.selectedCount;
          if (count === 0) {
            return;
          }
          if (count >= beneficiaries.length) {
            setError('Conservez au moins un profil.');
            return;
          }
          void confirmDelete(confirm, {
            title:
              count === 1
                ? 'Supprimer ce profil ?'
                : `Supprimer ${count} profils ?`,
            message:
              'Les soins déjà créés restent (id bénéficiaire inchangé).',
            onConfirm: () => {
              deleteBeneficiaries(selection.selectedIds);
              selection.exit();
            },
          });
        }}
        allowSelection={beneficiaries.length > 1}
      />
      {beneficiaries.map((item) => {
        const active = item.id === activeBeneficiaryId;
        const selected = selection.isSelected(item.id);
        return (
          <View
            key={item.id}
            style={[
              styles.row,
              active && !selection.active && styles.rowActive,
              selection.active && selected && styles.rowSelected,
            ]}
          >
            {selection.active ? (
              <Pressable
                style={styles.rowMain}
                onPress={() => selection.toggle(item.id)}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: selected }}
              >
                <View style={styles.selectRow}>
                  <SelectMark selected={selected} />
                  <View style={styles.rowMain}>
                    <Text style={styles.rowTitle}>
                      {beneficiaryDisplayName(item)}
                    </Text>
                    <Text style={styles.rowMeta}>
                      {active ? 'Actif' : 'Profil'}
                    </Text>
                  </View>
                </View>
              </Pressable>
            ) : (
              <>
                <Pressable
                  style={styles.rowMain}
                  onPress={() => setActiveBeneficiaryId(item.id)}
                >
                  <Text style={styles.rowTitle}>
                    {beneficiaryDisplayName(item)}
                  </Text>
                  <Text style={styles.rowMeta}>
                    {active
                      ? 'Actif — utilisé pour l’import'
                      : 'Toucher pour activer'}
                  </Text>
                </Pressable>
                <EntityActions
                  onEdit={() => startEdit(item.id)}
                  onDelete={() => {
                    if (beneficiaries.length <= 1) {
                      setError('Conservez au moins un profil.');
                      return;
                    }
                    void confirmDelete(confirm, {
                      title: 'Supprimer ce profil ?',
                      message: `« ${beneficiaryDisplayName(item)} » sera retiré. Les soins déjà créés restent (id inchangé).`,
                      onConfirm: () => deleteBeneficiary(item.id),
                    });
                  }}
                />
              </>
            )}
          </View>
        );
      })}

      <View style={styles.form}>
        <Text style={styles.formTitle}>Ne garder que les dépenses engagées</Text>
        <Text style={styles.helper}>
          Retire les remboursements CPAM, les remboursements mutuelle, les
          virements, et les preuves liées à ces éléments. Retire aussi les
          soins nés seulement d’un remboursement, sans paiement de l’étape 1.
          Restent les paiements (montant payé renseigné, ou preuve de paiement
          liée), les profils et le bénéficiaire actif. Les preuves de paiement
          restent.
        </Text>
        <Text style={styles.helper}>
          {step1PaymentCount} dépense(s) · {cpamReimbursements.length} CPAM ·{' '}
          {mutualReimbursements.length} mutuelle · {bankTransfers.length}{' '}
          virement(s)
        </Text>
        <PrimaryButton
          label="Ne garder que les dépenses"
          variant="danger"
          disabled={!canPurgeOutsideExpenses}
          onPress={() => {
            void confirmDelete(confirm, {
              title: 'Ne garder que les dépenses engagées ?',
              message:
                'Les remboursements CPAM, les remboursements mutuelle, les virements et leurs liens vers les soins seront retirés. Les soins sans paiement de l’étape 1, nés seulement d’un remboursement, seront aussi retirés. Restent les paiements (montant payé renseigné, ou preuve de paiement liée), les profils et le bénéficiaire actif. Cette action est irréversible sur cet appareil et, si vous êtes connecté, sur le snapshot cloud.',
              confirmLabel: 'Purger',
              onConfirm: () => {
                purgeExceptExpenses();
                void pushSnapshotNow();
              },
            });
          }}
        />
      </View>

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
  helper: {
    fontSize: 13,
    lineHeight: 18,
    color: colors.textMuted,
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
  rowSelected: {
    borderColor: colors.accent,
    backgroundColor: colors.accentSoft,
  },
  selectRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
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
