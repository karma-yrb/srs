import { router } from 'expo-router';
import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { ActiveBeneficiaryPicker } from '@/components/ActiveBeneficiaryPicker';
import { EntityActions } from '@/components/EntityActions';
import { InfoCard } from '@/components/InfoCard';
import { NoticeBanner } from '@/components/NoticeBanner';
import { PrimaryButton } from '@/components/PrimaryButton';
import { Screen } from '@/components/Screen';
import { formatReferenceMeta } from '@/domain/cpamMatching';
import { findDuplicateLines } from '@/domain/duplicateProof';
import { centsToEuroLabel } from '@/domain/resteACharge';
import { useConfirm } from '@/state/ConfirmDialog';
import { useProofStore } from '@/state/ProofStore';
import { colors } from '@/theme/colors';
import { PROOF_TYPE_LABELS } from '@/types/preuve';
import { formatDisplayDate } from '@/utils/date';

export default function PreuvesScreen() {
  const {
    linesToClassify,
    registeredLines,
    lines,
    batches,
    careExpenses,
    activeBeneficiaryId,
    deleteLine,
  } = useProofStore();
  const confirm = useConfirm();
  const pendingValidation = lines.filter(
    (line) =>
      line.validationStatus === 'a_valider' &&
      (line.beneficiaryId == null ||
        line.beneficiaryId === activeBeneficiaryId),
  );

  const duplicateIds = useMemo(() => {
    const ids = new Set<string>();
    for (const line of [...pendingValidation, ...linesToClassify]) {
      const matches = findDuplicateLines(
        {
          date: line.date,
          amountCents: line.amountCents,
          label: line.label,
          reference: line.reference,
          beneficiaryId: line.beneficiaryId ?? activeBeneficiaryId,
        },
        lines,
        {
          excludeLineId: line.id,
          fallbackBeneficiaryId: activeBeneficiaryId,
        },
      );
      if (matches.length > 0) {
        ids.add(line.id);
      }
    }
    return ids;
  }, [activeBeneficiaryId, lines, linesToClassify, pendingValidation]);

  function careLabel(careExpenseId?: string): string | undefined {
    if (!careExpenseId) {
      return undefined;
    }
    return careExpenses.find((item) => item.id === careExpenseId)?.label;
  }

  function askDelete(lineId: string, title: string) {
    void confirm({
      title: 'Supprimer cette preuve ?',
      message: `« ${title} » sera retirée de la file / des preuves enregistrées.`,
      tone: 'danger',
      confirmLabel: 'Supprimer',
    }).then((ok) => {
      if (ok) {
        deleteLine(lineId);
      }
    });
  }

  return (
    <Screen
      title="Preuves"
      subtitle="Imports filtrés sur le bénéficiaire actif, puis file à classer vers un soin."
    >
      <ActiveBeneficiaryPicker />
      <PrimaryButton
        label="Ajouter une preuve"
        onPress={() => router.push('/preuves/ajouter')}
      />

      {duplicateIds.size > 0 ? (
        <NoticeBanner
          tone="warning"
          title={`${duplicateIds.size} doublon(s) signalé(s)`}
          message="Même date + montant + intitulé (normalisé) pour le bénéficiaire actif. Ouvrez la validation pour ignorer ou conserver volontairement — rien n’est bloqué en silence."
        />
      ) : null}

      <View style={styles.statsRow}>
        <View style={styles.stat}>
          <Text style={styles.statValue}>{pendingValidation.length}</Text>
          <Text style={styles.statLabel}>À valider</Text>
        </View>
        <View style={styles.stat}>
          <Text style={styles.statValue}>{linesToClassify.length}</Text>
          <Text style={styles.statLabel}>À classer</Text>
        </View>
        <View style={styles.stat}>
          <Text style={styles.statValue}>{registeredLines.length}</Text>
          <Text style={styles.statLabel}>Classées</Text>
        </View>
        <View style={styles.stat}>
          <Text style={styles.statValue}>{batches.length}</Text>
          <Text style={styles.statLabel}>Lots</Text>
        </View>
      </View>

      <Text style={styles.sectionTitle}>File à classer</Text>
      {linesToClassify.length === 0 ? (
        <Text style={styles.empty}>
          Aucune ligne en attente. Ajoutez une capture pour démarrer l&apos;OCR.
        </Text>
      ) : (
        linesToClassify.map((line) => {
          const isDup = duplicateIds.has(line.id);
          return (
          <InfoCard
            key={line.id}
            title={line.label ?? 'Ligne OCR'}
            date={formatDisplayDate(line.date)}
            meta={`${PROOF_TYPE_LABELS[line.proofType]}${formatReferenceMeta(line.reference, line.natureCode) ? ` · ${formatReferenceMeta(line.reference, line.natureCode)}` : ''} · conf. ${Math.round(line.confidence * 100)}%`}
            amount={
              line.amountCents != null
                ? centsToEuroLabel(line.amountCents)
                : undefined
            }
            badge={isDup ? 'Doublon · à classer' : 'À classer'}
            badgeTone={isDup ? 'warning' : 'default'}
            actions={
              <EntityActions
                onEdit={() =>
                  router.push({
                    pathname: '/editer/preuve',
                    params: { lineId: line.id },
                  })
                }
                onDelete={() =>
                  askDelete(line.id, line.label ?? 'Ligne OCR')
                }
              />
            }
          >
            <PrimaryButton
              label="Rattacher à un soin"
              variant="secondary"
              onPress={() =>
                router.push({
                  pathname: '/preuves/lier',
                  params: { lineId: line.id },
                })
              }
            />
          </InfoCard>
          );
        })
      )}

      {pendingValidation.length > 0 ? (
        <>
          <Text style={styles.sectionTitle}>Validation OCR en cours</Text>
          {pendingValidation.map((line) => {
            const isDup = duplicateIds.has(line.id);
            return (
            <InfoCard
              key={line.id}
              title={line.label ?? 'Extraction OCR'}
              date={formatDisplayDate(line.date)}
              meta={`${PROOF_TYPE_LABELS[line.proofType]}${formatReferenceMeta(line.reference, line.natureCode) ? ` · ${formatReferenceMeta(line.reference, line.natureCode)}` : ''} · source ${line.ocrSource}`}
              amount={
                line.amountCents != null
                  ? centsToEuroLabel(line.amountCents)
                  : undefined
              }
              badge={isDup ? 'Doublon · à corriger' : 'À corriger'}
              badgeTone={isDup ? 'warning' : 'default'}
              actions={
                <EntityActions
                  onEdit={() =>
                    router.push({
                      pathname: '/preuves/valider',
                      params: { lineId: line.id },
                    })
                  }
                  onDelete={() =>
                    askDelete(line.id, line.label ?? 'Extraction OCR')
                  }
                />
              }
            />
            );
          })}
        </>
      ) : null}

      <Text style={styles.sectionTitle}>Preuves enregistrées</Text>
      {registeredLines.length === 0 ? (
        <Text style={styles.empty}>
          Aucune preuve classée pour l&apos;instant.
        </Text>
      ) : (
        registeredLines.map((line) => (
          <InfoCard
            key={line.id}
            title={line.label ?? 'Preuve classée'}
            date={formatDisplayDate(line.date)}
            meta={`${PROOF_TYPE_LABELS[line.proofType]}${formatReferenceMeta(line.reference, line.natureCode) ? ` · ${formatReferenceMeta(line.reference, line.natureCode)}` : ''}${careLabel(line.careExpenseId) ? ` · ${careLabel(line.careExpenseId)}` : ''}`}
            amount={
              line.amountCents != null
                ? centsToEuroLabel(line.amountCents)
                : undefined
            }
            badge="Classée"
            actions={
              <EntityActions
                onEdit={() =>
                  router.push({
                    pathname: '/editer/preuve',
                    params: { lineId: line.id },
                  })
                }
                onDelete={() =>
                  askDelete(line.id, line.label ?? 'Preuve classée')
                }
              />
            }
          />
        ))
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  statsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  stat: {
    flexGrow: 1,
    flexBasis: 70,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    padding: 12,
    gap: 4,
  },
  statValue: {
    fontSize: 20,
    fontWeight: '700',
    color: colors.text,
  },
  statLabel: {
    fontSize: 12,
    color: colors.textMuted,
  },
  sectionTitle: {
    marginTop: 8,
    fontSize: 16,
    fontWeight: '700',
    color: colors.text,
  },
  empty: {
    fontSize: 14,
    lineHeight: 20,
    color: colors.textMuted,
  },
});
