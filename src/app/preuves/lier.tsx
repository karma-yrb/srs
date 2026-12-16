import { router, useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { NoticeBanner } from '@/components/NoticeBanner';
import { PrimaryButton } from '@/components/PrimaryButton';
import { Screen } from '@/components/Screen';
import {
  findSiblingLinesByReference,
  formatReferenceMeta,
  groupLinesByReference,
} from '@/domain/cpamMatching';
import { careStatusLabel } from '@/domain/careStatus';
import { suggestCareMatches } from '@/domain/matchCare';
import { centsToEuroLabel } from '@/domain/resteACharge';
import {
  batchValidationProgress,
  nextPendingValidationInBatch,
} from '@/domain/validationQueue';
import { useProofStore } from '@/state/ProofStore';
import { colors } from '@/theme/colors';
import { PROOF_TYPE_LABELS, type ExtractedLine } from '@/types/preuve';
import { formatDisplayDate } from '@/utils/date';

/** Après liaison (ou report) : enchaîne la prochaine validation du lot. */
function continueBatchOrPreuves(
  lines: ExtractedLine[],
  batchId: string,
  excludeLineId: string,
) {
  const next = nextPendingValidationInBatch(lines, batchId, excludeLineId);
  if (next) {
    router.replace({
      pathname: '/preuves/valider',
      params: { lineId: next.id },
    });
    return;
  }
  router.replace('/(tabs)/preuves');
}

export default function LierPreuveScreen() {
  const { lineId } = useLocalSearchParams<{ lineId: string }>();
  const {
    lines,
    activeCareExpenses,
    cpamReimbursements,
    linkLineToCare,
    createCareFromLine,
  } = useProofStore();

  const line = useMemo(
    () => lines.find((item) => item.id === lineId),
    [lineId, lines],
  );

  const suggestions = useMemo(
    () =>
      line
        ? suggestCareMatches(line, activeCareExpenses, cpamReimbursements)
        : [],
    [activeCareExpenses, cpamReimbursements, line],
  );

  const siblings = useMemo(
    () => (line ? findSiblingLinesByReference(line, lines) : []),
    [line, lines],
  );

  const refGroup = useMemo(() => {
    if (!line?.reference) {
      return null;
    }
    return (
      groupLinesByReference([line, ...siblings]).find(
        (group) => group.matchingKey === line.reference || group.lines.some((l) => l.id === line.id),
      ) ?? null
    );
  }, [line, siblings]);

  const progress = useMemo(
    () => (line ? batchValidationProgress(lines, line) : null),
    [line, lines],
  );

  const hasMoreInBatch = line
    ? nextPendingValidationInBatch(lines, line.batchId, line.id) != null
    : false;

  if (!line) {
    return (
      <Screen title="Rattacher" subtitle="Ligne introuvable.">
        <PrimaryButton
          label="Retour"
          onPress={() => router.replace('/(tabs)/preuves')}
        />
      </Screen>
    );
  }

  function finishLine() {
    continueBatchOrPreuves(lines, line!.batchId, line!.id);
  }

  function link(careId: string) {
    linkLineToCare(line!.id, careId);
    finishLine();
  }

  return (
    <Screen
      title="Rattacher au soin"
      subtitle="Liez la ligne validée à un soin existant, ou créez le soin manquant."
    >
      {progress && progress.total > 1 ? (
        <NoticeBanner
          tone="info"
          title={`Lot multi-lignes · ${progress.current} / ${progress.total}`}
          message={
            hasMoreInBatch
              ? `Après ce choix (lier ou non), la validation enchaîne sur la ligne suivante du lot (${progress.remainingToValidate} restante(s)).`
              : 'Dernière ligne de ce lot. Après ce choix, retour à Preuves.'
          }
        />
      ) : null}

      <View style={styles.summary}>
        <Text style={styles.summaryTitle}>{line.label ?? 'Ligne OCR'}</Text>
        <Text style={styles.summaryMeta}>
          {PROOF_TYPE_LABELS[line.proofType]}
          {line.date ? ` · ${formatDisplayDate(line.date)}` : ''}
          {line.amountCents != null
            ? ` · ${centsToEuroLabel(line.amountCents)}`
            : ''}
        </Text>
        {formatReferenceMeta(line.reference, line.natureCode) ? (
          <Text style={styles.summaryMeta}>
            {formatReferenceMeta(line.reference, line.natureCode)}
          </Text>
        ) : null}
      </View>

      {refGroup && siblings.length > 0 ? (
        <NoticeBanner
          tone="info"
          title={
            refGroup.kind === 'pharmacie'
              ? `Même opération pharmacie (${siblings.length + 1} lignes)`
              : refGroup.kind === 'consultation'
                ? `Même opération consultation (${siblings.length + 1} lignes)`
                : `Même réf CPAM (${siblings.length + 1} lignes)`
          }
          message={`${refGroup.summaryLabel}. Codes : ${refGroup.natureCodes.join(', ') || '—'}. Versé net ${centsToEuroLabel(refGroup.totalVersedCents)}. Liez idéalement toutes ces lignes au même soin.`}
        />
      ) : null}

      <Text style={styles.section}>Suggestions</Text>
      {suggestions.length === 0 ? (
        <Text style={styles.empty}>
          Aucune suggestion automatique (montant / date). Choisissez un soin
          ci-dessous.
        </Text>
      ) : (
        suggestions.map((care) => (
          <Pressable
            key={`suggest-${care.id}`}
            style={styles.careRow}
            onPress={() => link(care.id)}
          >
            <View style={styles.careMain}>
              <Text style={styles.careTitle}>{care.label}</Text>
              <Text style={styles.careMeta}>
                {formatDisplayDate(care.careDate)}
                {care.practitioner ? ` · ${care.practitioner}` : ''} ·{' '}
                {careStatusLabel(care.status)}
              </Text>
            </View>
            <Text style={styles.careAmount}>
              {centsToEuroLabel(care.amountPaidCents)}
            </Text>
          </Pressable>
        ))
      )}

      <Text style={styles.section}>Soins du bénéficiaire actif</Text>
      {activeCareExpenses.map((care) => (
        <Pressable
          key={care.id}
          style={styles.careRow}
          onPress={() => link(care.id)}
        >
          <View style={styles.careMain}>
            <Text style={styles.careTitle}>{care.label}</Text>
            <Text style={styles.careMeta}>
              {formatDisplayDate(care.careDate)}
              {care.practitioner ? ` · ${care.practitioner}` : ''} ·{' '}
              {careStatusLabel(care.status)}
            </Text>
          </View>
          <Text style={styles.careAmount}>
            {centsToEuroLabel(care.amountPaidCents)}
          </Text>
        </Pressable>
      ))}

      <PrimaryButton
        label="Créer un soin depuis cette ligne"
        onPress={() => {
          createCareFromLine(line.id);
          finishLine();
        }}
      />
      <PrimaryButton
        label={
          hasMoreInBatch
            ? 'Plus tard (ligne suivante du lot)'
            : 'Plus tard (rester à classer)'
        }
        variant="secondary"
        onPress={finishLine}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  summary: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    padding: 14,
    gap: 4,
  },
  summaryTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.text,
  },
  summaryMeta: {
    fontSize: 13,
    color: colors.textMuted,
  },
  section: {
    marginTop: 6,
    fontSize: 15,
    fontWeight: '700',
    color: colors.text,
  },
  empty: {
    fontSize: 13,
    color: colors.textMuted,
    lineHeight: 19,
  },
  careRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    padding: 14,
  },
  careMain: {
    flex: 1,
    gap: 3,
  },
  careTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.text,
  },
  careMeta: {
    fontSize: 12,
    color: colors.textMuted,
  },
  careAmount: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.accent,
  },
});
