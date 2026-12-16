import { router, useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { CareAmountLabel } from '@/components/CareAmountLabel';
import { NoticeBanner } from '@/components/NoticeBanner';
import { PrimaryButton } from '@/components/PrimaryButton';
import { Screen } from '@/components/Screen';
import {
  findSiblingLinesByReference,
  formatReferenceMeta,
  groupComparableAmountCents,
  groupLinesByReference,
} from '@/domain/cpamMatching';
import { careStatusLabel } from '@/domain/careStatus';
import { suggestCareMatchesDetailed } from '@/domain/matchCare';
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
  excludeLineIds: string[],
) {
  const exclude = new Set(excludeLineIds);
  const next = nextPendingValidationInBatch(
    lines,
    batchId,
    excludeLineIds[0] ?? '',
  );
  if (next && !exclude.has(next.id)) {
    router.replace({
      pathname: '/preuves/valider',
      params: { lineId: next.id },
    });
    return;
  }
  const other = lines.find(
    (item) =>
      item.batchId === batchId &&
      item.validationStatus === 'a_valider' &&
      !exclude.has(item.id),
  );
  if (other) {
    router.replace({
      pathname: '/preuves/valider',
      params: { lineId: other.id },
    });
    return;
  }
  router.replace('/(tabs)/preuves');
}

function linkableSiblingIds(
  line: ExtractedLine,
  siblings: ExtractedLine[],
): string[] {
  return [line, ...siblings]
    .filter(
      (item) =>
        item.validationStatus === 'a_classer' ||
        item.validationStatus === 'validee' ||
        item.id === line.id,
    )
    .filter(
      (item) =>
        !item.careExpenseId ||
        item.validationStatus === 'a_classer' ||
        item.id === line.id,
    )
    .map((item) => item.id);
}

export default function LierPreuveScreen() {
  const { lineId } = useLocalSearchParams<{ lineId: string }>();
  const {
    lines,
    activeCareExpenses,
    cpamReimbursements,
    mutualReimbursements,
    linkLineToCare,
    linkLinesToCare,
    createCareFromLine,
  } = useProofStore();

  const line = useMemo(
    () => lines.find((item) => item.id === lineId),
    [lineId, lines],
  );

  const suggestions = useMemo(
    () =>
      line
        ? suggestCareMatchesDetailed(
            line,
            activeCareExpenses,
            cpamReimbursements,
            lines,
          )
        : [],
    [activeCareExpenses, cpamReimbursements, line, lines],
  );

  const siblings = useMemo(
    () => (line ? findSiblingLinesByReference(line, lines) : []),
    [line, lines],
  );

  const batchLineIds = useMemo(
    () => (line ? linkableSiblingIds(line, siblings) : []),
    [line, siblings],
  );

  const refGroup = useMemo(() => {
    if (!line?.reference) {
      return null;
    }
    return (
      groupLinesByReference([line, ...siblings]).find(
        (group) =>
          group.matchingKey === line.reference ||
          group.lines.some((item) => item.id === line.id),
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

  const canBatchLink = Boolean(refGroup && batchLineIds.length > 1);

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

  function finishAfterIds(ids: string[]) {
    continueBatchOrPreuves(lines, line!.batchId, ids);
  }

  function linkOne(careId: string) {
    linkLineToCare(line!.id, careId);
    finishAfterIds([line!.id]);
  }

  function linkBatch(careId: string) {
    const ids = batchLineIds.length > 0 ? batchLineIds : [line!.id];
    if (ids.length > 1) {
      linkLinesToCare(ids, careId);
    } else {
      linkLineToCare(line!.id, careId);
    }
    finishAfterIds(ids);
  }

  const comparable =
    refGroup != null ? groupComparableAmountCents(refGroup) : null;

  return (
    <Screen
      title="Rattacher au soin"
      subtitle="Liez la ligne validée à un soin existant, ou créez le soin manquant."
    >
      {progress && progress.total > 1 && progress.remainingToValidate > 0 ? (
        <NoticeBanner
          tone="info"
          title={`Lot multi-lignes · ${progress.current} / ${progress.total}`}
          message={
            hasMoreInBatch
              ? `Après ce choix (lier ou non), la validation enchaîne sur la ligne suivante du lot (${progress.remainingToValidate} restante(s)).`
              : 'Dernière ligne à valider de ce lot. Après ce choix, retour à Preuves.'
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
          message={`${refGroup.summaryLabel}. Codes : ${refGroup.natureCodes.join(', ') || '—'}. Versé net ${centsToEuroLabel(refGroup.totalVersedCents)}${
            comparable != null && comparable > 0
              ? ` · comparable PH/HD ou honoraires ${centsToEuroLabel(comparable)}`
              : ''
          }. Vous pouvez rattacher les ${batchLineIds.length} lignes sœurs d’un coup (création ou lien).`}
        />
      ) : null}

      {line.proofType === 'paiement_soin' && line.reference && siblings.length === 0 ? (
        <NoticeBanner
          tone="info"
          title="Réf CPAM conservée pour le rapprochement"
          message={`Réf ${line.reference} sera enregistrée sur le soin. Quand un relevé CPAM avec la même réf arrivera, il pourra être proposé et lié automatiquement.`}
        />
      ) : null}

      {line.proofType === 'paiement_soin' &&
      line.amountCents != null &&
      line.amountCents > 0 ? (
        <NoticeBanner
          tone="info"
          title="Montant payé"
          message={`${centsToEuroLabel(line.amountCents)} sera reporté sur le soin (création ou rattachement).`}
        />
      ) : null}

      {line.proofType === 'paiement_soin' &&
      (line.amountCents == null || line.amountCents <= 0) ? (
        <NoticeBanner
          tone="warning"
          title="Montant payé manquant"
          message="Sans montant sur cette preuve, le soin ne sera pas marqué « Payé ». Revenez à la validation pour saisir le montant, ou créez le soin puis complétez-le."
        />
      ) : null}

      <Text style={styles.section}>Suggestions</Text>
      {suggestions.length === 0 ? (
        <Text style={styles.empty}>
          Aucune suggestion automatique (date / montant / type). Choisissez un
          soin ci-dessous.
        </Text>
      ) : (
        suggestions.map((item) => (
          <View key={`suggest-${item.care.id}`} style={styles.suggestBlock}>
            <Pressable
              style={styles.careRow}
              onPress={() =>
                canBatchLink ? linkBatch(item.care.id) : linkOne(item.care.id)
              }
            >
              <View style={styles.careMain}>
                <Text style={styles.careTitle}>{item.care.label}</Text>
                <Text style={styles.careMeta}>
                  {formatDisplayDate(item.care.careDate)}
                  {item.care.practitioner
                    ? ` · ${item.care.practitioner}`
                    : ''}{' '}
                  · {careStatusLabel(item.care.status)}
                </Text>
                {item.reasons.length > 0 ? (
                  <Text style={styles.careReasons}>
                    {item.reasons.slice(0, 3).join(' · ')}
                  </Text>
                ) : null}
              </View>
              <CareAmountLabel
                care={item.care}
                cpam={cpamReimbursements.find(
                  (r) => r.careExpenseId === item.care.id,
                )}
                mutual={mutualReimbursements.find(
                  (r) => r.careExpenseId === item.care.id,
                )}
              />
            </Pressable>
            {canBatchLink ? (
              <PrimaryButton
                label={`Rattacher les ${batchLineIds.length} lignes de l’opération`}
                variant="secondary"
                onPress={() => linkBatch(item.care.id)}
              />
            ) : null}
          </View>
        ))
      )}

      <Text style={styles.section}>Soins du bénéficiaire actif</Text>
      {activeCareExpenses.map((care) => (
        <Pressable
          key={care.id}
          style={styles.careRow}
          onPress={() => (canBatchLink ? linkBatch(care.id) : linkOne(care.id))}
        >
          <View style={styles.careMain}>
            <Text style={styles.careTitle}>{care.label}</Text>
            <Text style={styles.careMeta}>
              {formatDisplayDate(care.careDate)}
              {care.practitioner ? ` · ${care.practitioner}` : ''} ·{' '}
              {careStatusLabel(care.status)}
            </Text>
          </View>
          <CareAmountLabel
            care={care}
            cpam={cpamReimbursements.find((r) => r.careExpenseId === care.id)}
            mutual={mutualReimbursements.find(
              (r) => r.careExpenseId === care.id,
            )}
          />
        </Pressable>
      ))}

      {canBatchLink ? (
        <PrimaryButton
          label={`Créer un soin et rattacher l’opération (${batchLineIds.length} lignes)`}
          onPress={() => {
            createCareFromLine(line.id, { includeSiblingRefs: true });
            finishAfterIds(batchLineIds);
          }}
        />
      ) : (
        <PrimaryButton
          label="Créer un soin depuis cette ligne"
          onPress={() => {
            createCareFromLine(line.id);
            finishAfterIds([line.id]);
          }}
        />
      )}
      {!canBatchLink ? null : (
        <PrimaryButton
          label="Créer un soin depuis cette ligne seule"
          variant="secondary"
          onPress={() => {
            createCareFromLine(line.id);
            finishAfterIds([line.id]);
          }}
        />
      )}
      <PrimaryButton
        label={
          hasMoreInBatch
            ? 'Plus tard (ligne suivante du lot)'
            : 'Plus tard (rester à classer)'
        }
        variant="secondary"
        onPress={() => finishAfterIds([line.id])}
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
  suggestBlock: {
    gap: 8,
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
  careReasons: {
    fontSize: 12,
    color: colors.accent,
    lineHeight: 16,
  },
});
