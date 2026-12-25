import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { CareAmountLabel } from '@/components/soins/CareAmountLabel';
import { CarePills } from '@/components/soins/CarePills';
import { ChoiceChips } from '@/components/ui/ChoiceChips';
import { NoticeBanner } from '@/components/ui/NoticeBanner';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { Screen } from '@/components/ui/Screen';
import { TagPicker } from '@/components/soins/TagPicker';
import {
  CARE_EXPENSE_CATEGORY_OPTIONS,
  careExpenseCategoryLabel,
  normalizeCareExpenseCategory,
  suggestCareExpenseCategory,
} from '@/domain/soin/careExpenseCategory';
import {
  findTagByLabel,
  resolveTagLabels,
  suggestTagLabelsFromLine,
} from '@/domain/soin/careTags';
import {
  mergeAttachedCpamLines,
  sumCpamAttachedAmountCents,
} from '@/domain/cpam/cpamAttachedAmount';
import {
  findSiblingLinesByReference,
  formatReferenceMeta,
  groupLinesByReference,
} from '@/domain/cpam/cpamMatching';
import { careStatusLabel } from '@/domain/soin/careStatus';
import {
  linkableSiblingIds,
  nextRouteAfterLink,
} from '@/domain/preuves/linkBatchNavigation';
import { firstSearchParam } from '@/utils/searchParam';
import { canSplitMutualLotLine } from '@/domain/mutuelle/mutualLotSplit';
import { isZeroMutualLotCare } from '@/domain/mutuelle/mutualLotFields';
import { sortCareSuggestionsByDateAndAmount } from '@/domain/preuves/manualEntry';
import {
  splitCareSuggestionsForDisplay,
  suggestCareMatchesDetailed,
  type CareMatchSuggestion,
} from '@/domain/rapprochement/matchCare';
import { MoreSuggestionsToggle } from '@/components/preuves/MoreSuggestionsToggle';
import { suggestBankTransferMatches } from '@/domain/rapprochement/matchBankTransfer';
import { BankTransferSuggestionList } from '@/components/preuves/BankTransferSuggestionList';
import { CpamCalculationAccordion } from '@/components/preuves/CpamCalculationAccordion';
import { CpamDatesBlock } from '@/components/preuves/CpamDatesBlock';
import {
  isCpamDestinatairePayment,
  isCpamInformationLine,
} from '@/domain/cpam/cpamLineRole';
import {
  buildCpamLotCalculation,
  cpamGroupLinkBannerMessage,
  cpamLinkHeaderAmountLabel,
  datesForCpamLine,
} from '@/display/cpamScreenDisplay';
import {
  batchValidationProgress,
  nextPendingValidationInBatch,
} from '@/domain/preuves/validationQueue';
import { useConfirm } from '@/state/ConfirmDialog';
import { useProofStore } from '@/state/ProofStore';
import { colors } from '@/theme/colors';
import { PROOF_TYPE_LABELS } from '@/types/preuve';
import type { CareExpenseCategory } from '@/types/remboursement';
import { formatDisplayDate } from '@/utils/date';
import { centsToEuroLabel } from '@/utils/money';

function askLinkConfirm(
  confirm: ReturnType<typeof useConfirm>,
  title: string,
  message: string,
  onConfirm: () => void,
) {
  void confirm({
    title,
    message,
    tone: 'primary',
    confirmLabel: 'Confirmer',
    cancelLabel: 'Annuler',
  }).then((ok) => {
    if (ok) {
      onConfirm();
    }
  });
}

function parsePipeParam(raw: string | string[] | undefined): string[] {
  const value = firstSearchParam(raw);
  if (!value) {
    return [];
  }
  return value
    .split('|')
    .map((item) => item.trim())
    .filter(Boolean);
}

export default function LierPreuveScreen() {
  const params = useLocalSearchParams<{
    lineId: string;
    category?: string | string[];
    careCategory?: string | string[];
    tags?: string | string[];
    tagIds?: string | string[];
  }>();
  const { lineId } = params;
  const {
    lines,
    batches,
    activeCareExpenses,
    cpamReimbursements,
    mutualReimbursements,
    bankTransfers,
    tagVocabulary,
    linkLineToCare,
    linkLinesToCare,
    createCareFromLine,
    updateCareExpense,
    ensureTag,
    linkBankTransferToCpamReimbursements,
  } = useProofStore();
  const confirm = useConfirm();

  const line = useMemo(
    () => lines.find((item) => item.id === lineId),
    [lineId, lines],
  );

  const paramTagLabels = useMemo(() => parsePipeParam(params.tags), [params.tags]);
  const paramTagIds = useMemo(() => parsePipeParam(params.tagIds), [params.tagIds]);
  const categoryFromParams = firstSearchParam(
    params.careCategory ?? params.category,
  );
  const initialCategory = normalizeCareExpenseCategory(
    categoryFromParams ??
      suggestCareExpenseCategory({
        natureCode: line?.natureCode,
        label: line?.label,
      }) ??
      'autre',
  );
  const [category, setCategory] =
    useState<CareExpenseCategory>(initialCategory);
  // Prefere tagIds de route (stables) ; complète via libellés si besoin.
  const [tagIds, setTagIds] = useState(() => {
    const ids: string[] = [...paramTagIds];
    for (const label of paramTagLabels) {
      const found = findTagByLabel(tagVocabulary, label);
      if (found && !ids.includes(found.id)) {
        ids.push(found.id);
      }
    }
    return ids;
  });
  const softTagSuggestions = useMemo(
    () =>
      suggestTagLabelsFromLine({
        natureCode: line?.natureCode,
        label: line?.label,
      }),
    [line?.label, line?.natureCode],
  );

  const selectedTagLabels = useMemo(
    () => resolveTagLabels(tagVocabulary, tagIds),
    [tagIds, tagVocabulary],
  );

  const lineTagLabelsForMatch = useMemo(() => {
    const missing = paramTagLabels.filter(
      (label) => !findTagByLabel(tagVocabulary, label),
    );
    return [...new Set([...selectedTagLabels, ...missing, ...softTagSuggestions])];
  }, [paramTagLabels, selectedTagLabels, softTagSuggestions, tagVocabulary]);

  const careTagLabelsById = useMemo(() => {
    const map: Record<string, string[]> = {};
    for (const care of activeCareExpenses) {
      map[care.id] = resolveTagLabels(tagVocabulary, care.tags);
    }
    return map;
  }, [activeCareExpenses, tagVocabulary]);

  function createOptions(includeSiblingRefs?: boolean) {
    const fromSelection = resolveTagLabels(tagVocabulary, tagIds);
    const missing = paramTagLabels.filter(
      (label) => !findTagByLabel(tagVocabulary, label),
    );
    return {
      includeSiblingRefs,
      category,
      tagIds,
      tagLabels: [...fromSelection, ...missing],
    };
  }

  function applyCategoryIfNeeded(careId: string) {
    const care = activeCareExpenses.find((item) => item.id === careId);
    if (!care) {
      return;
    }
    const current = normalizeCareExpenseCategory(care.category);
    if (current === 'autre' && category !== 'autre') {
      updateCareExpense(careId, {
        category,
        tags: tagIds.length > 0 ? tagIds : care.tags,
      });
    } else if (tagIds.length > 0) {
      const merged = [...new Set([...(care.tags ?? []), ...tagIds])];
      if (merged.length !== (care.tags?.length ?? 0)) {
        updateCareExpense(careId, { tags: merged });
      }
    }
  }

  const bankSuggestions = useMemo(
    () =>
      line?.proofType === 'virement_banque'
        ? suggestBankTransferMatches({
            line,
            cares: activeCareExpenses,
            cpamReimbursements,
            mutualReimbursements,
            bankTransfers,
            allLines: lines,
            batches,
          })
        : [],
    [
      activeCareExpenses,
      bankTransfers,
      batches,
      cpamReimbursements,
      line,
      lines,
      mutualReimbursements,
    ],
  );

  const suggestions = useMemo(
    () =>
      line
        ? suggestCareMatchesDetailed(
            line,
            activeCareExpenses,
            cpamReimbursements,
            lines,
            mutualReimbursements,
            bankTransfers,
            {
              lineCategory: category,
              lineTagLabels: lineTagLabelsForMatch,
              careTagLabelsById,
            },
          )
        : [],
    [
      activeCareExpenses,
      bankTransfers,
      careTagLabelsById,
      category,
      cpamReimbursements,
      line,
      lineTagLabelsForMatch,
      lines,
      mutualReimbursements,
    ],
  );
  const splitSuggestions = useMemo(() => {
    const split = splitCareSuggestionsForDisplay(suggestions);
    return {
      visible: sortCareSuggestionsByDateAndAmount(split.visible),
      folded: sortCareSuggestionsByDateAndAmount(split.folded),
    };
  }, [suggestions]);

  const caresSorted = useMemo(
    () =>
      [...activeCareExpenses].sort((a, b) => {
        const dateCmp = a.careDate.localeCompare(b.careDate);
        if (dateCmp !== 0) {
          return dateCmp;
        }
        return a.amountPaidCents - b.amountPaidCents;
      }),
    [activeCareExpenses],
  );

  const siblings = useMemo(
    () =>
      line?.proofType === 'releve_cpam'
        ? findSiblingLinesByReference(line, lines)
        : [],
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
  const informationLine = Boolean(
    line && (isCpamInformationLine(line) || isCpamDestinatairePayment(line)),
  );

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
    const route = nextRouteAfterLink(lines, line!.batchId, ids);
    if (route.pathname === '/preuves/valider') {
      router.replace(route);
    } else {
      router.replace(route.pathname);
    }
  }

  function linkOne(careId: string) {
    linkLineToCare(line!.id, careId);
    applyCategoryIfNeeded(careId);
    finishAfterIds([line!.id]);
  }

  function linkBatch(careId: string) {
    const ids = batchLineIds.length > 0 ? batchLineIds : [line!.id];
    if (ids.length > 1) {
      linkLinesToCare(ids, careId);
    } else {
      linkLineToCare(line!.id, careId);
    }
    applyCategoryIfNeeded(careId);
    finishAfterIds(ids);
  }

  function confirmLink(careId: string, batch: boolean) {
    const attaching =
      batch && batchLineIds.length > 0
        ? lines.filter((item) => batchLineIds.includes(item.id))
        : [line!];
    const preview = sumCpamAttachedAmountCents(
      careId,
      mergeAttachedCpamLines({
        careExpenseId: careId,
        existingLines: lines,
        attaching,
      }),
    );
    const amountHint =
      preview != null && preview !== 0
        ? ` Le montant CPAM sera la somme des lignes rattachées, retenues négatives comprises : ${centsToEuroLabel(preview)}.`
        : '';
    askLinkConfirm(
      confirm,
      batch ? 'Rattacher l’opération à ce soin ?' : 'Rattacher cette ligne à ce soin ?',
      `Le rattachement n’est appliqué qu’après votre confirmation. Aucun lien n’est créé en silence.${amountHint}`,
      () => (batch ? linkBatch(careId) : linkOne(careId)),
    );
  }


  function renderCareSuggestion(item: CareMatchSuggestion) {
    return (
          <View key={`suggest-${item.care.id}`} style={styles.suggestBlock}>
            <Pressable
              style={styles.careRow}
              onPress={() => confirmLink(item.care.id, canBatchLink)}
            >
              <View style={styles.careMain}>
                <Text style={styles.careDate}>
                  {formatDisplayDate(item.care.careDate)}
                </Text>
                <Text style={styles.careTitle}>{item.care.label}</Text>
                <CarePills
                  category={item.care.category}
                  tagLabels={resolveTagLabels(tagVocabulary, item.care.tags)}
                />
                <Text style={styles.careMeta}>
                  {item.care.practitioner
                    ? `${item.care.practitioner} · `
                    : ''}
                  {careStatusLabel(item.care.status)}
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
                onPress={() => confirmLink(item.care.id, true)}
              />
            ) : null}
          </View>
    );
  }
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
        {line.date ? (
          <Text style={styles.summaryDate}>{formatDisplayDate(line.date)}</Text>
        ) : (
          <Text style={styles.summaryDateMissing}>Date manquante</Text>
        )}
        <Text style={styles.summaryTitle}>{line.label ?? 'Ligne OCR'}</Text>
        <Text style={styles.summaryMeta}>
          {PROOF_TYPE_LABELS[line.proofType]}
          {cpamLinkHeaderAmountLabel(line, refGroup)
            ? ` · ${cpamLinkHeaderAmountLabel(line, refGroup)}`
            : ''}
        </Text>
        {line.proofType === 'releve_cpam' ? (
          <CpamDatesBlock
            dates={datesForCpamLine({
              line,
              bankTransfers,
              pendingBankLines: lines,
            })}
          />
        ) : null}
        {line.proofType === 'virement_banque' && line.date ? (
          <CpamDatesBlock dates={{ bankCreditDate: line.date }} />
        ) : null}
        {line.proofType === 'releve_mutuelle' && line.paymentDate ? (
          <View>
            {line.date ? (
              <Text style={styles.summaryMeta}>
                Date des soins · {formatDisplayDate(line.date)}
              </Text>
            ) : null}
            <Text style={styles.summaryMeta}>
              Date du virement · {formatDisplayDate(line.paymentDate)}
            </Text>
          </View>
        ) : null}
        {canSplitMutualLotLine(line) ? (
          <NoticeBanner
            tone="mutuelle"
            title="Lot Plusieurs soins"
            message="Sans détail, rattachez ce lot comme un seul remboursement. Si vous avez le détail par soin, éclatez-le : la somme des montants doit égaler le lot."
          />
        ) : null}
        {canSplitMutualLotLine(line) ? (
          <PrimaryButton
            label="Éclater le lot"
            variant="secondary"
            tint={colors.edit}
            onPress={() =>
              router.push({
                pathname: '/preuves/eclater',
                params: { lineId: line.id },
              })
            }
          />
        ) : null}
        {isZeroMutualLotCare(line) ? (
          <NoticeBanner
            tone="info"
            title="Soin à 0,00 €"
            message="Ce soin n’attend aucun virement. Il reste visible dans le détail du lot. Choisissez le soin ci-dessous, sans suggestion automatique."
          />
        ) : null}
        {line.proofType === 'releve_cpam'
          ? (() => {
              const calculation = buildCpamLotCalculation({
                line,
                allLines: lines,
                batches,
              });
              return calculation ? (
                <CpamCalculationAccordion calculation={calculation} />
              ) : null;
            })()
          : null}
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
          message={cpamGroupLinkBannerMessage(refGroup, batchLineIds.length)}
        />
      ) : null}

      {line.proofType === 'paiement_soin' &&
      line.reference &&
      siblings.length === 0 ? (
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

      {informationLine ? (
        <>
          <NoticeBanner
            tone="info"
            title="Pour information"
            message="Cette ligne ne se rattache pas comme un remboursement reçu et ne devient pas un virement."
          />
          <PrimaryButton
            label="Retour aux preuves"
            onPress={() => router.replace('/(tabs)/preuves')}
          />
        </>
      ) : (
        <>
      <Text style={styles.section}>Nouveau soin</Text>
      <ChoiceChips
        label="Catégorie"
        value={category}
        onChange={setCategory}
        options={CARE_EXPENSE_CATEGORY_OPTIONS}
      />
      <TagPicker
        vocabulary={tagVocabulary}
        selectedIds={tagIds}
        onChange={setTagIds}
        onEnsureTag={ensureTag}
        softSuggestions={softTagSuggestions}
      />
      <Text style={styles.createHint}>
        Catégorie « {careExpenseCategoryLabel(category)} » appliquée à la
        création uniquement (pas au rattachement d’un soin existant).
      </Text>

      {line.proofType === 'virement_banque' ? (
        <BankTransferSuggestionList
          suggestions={bankSuggestions}
          allLines={lines}
          batches={batches}
          bankCreditDate={line.date}
          onConfirm={(suggestion) => {
            if (
              suggestion.confirmable === false ||
              suggestion.kind === 'cpam_ecart'
            ) {
              return;
            }
            void confirm({
              title: 'Confirmer cette suggestion ?',
              message: `${suggestion.title}\n${suggestion.detail}\n\nLe rattachement n’est appliqué qu’après votre validation.`,
              tone: 'primary',
              confirmLabel: 'Confirmer',
            }).then((ok) => {
              if (!ok) {
                return;
              }
              if (suggestion.reimbursementIds.length > 1) {
                linkBankTransferToCpamReimbursements(
                  line.id,
                  suggestion.reimbursementIds,
                );
                finishAfterIds([line.id]);
                return;
              }
              if (suggestion.careIds[0]) {
                linkOne(suggestion.careIds[0]);
              }
            });
          }}
        />
      ) : null}

      <Text style={styles.section}>Suggestions complémentaires</Text>
      {suggestions.length === 0 ? (
        <Text style={styles.empty}>
          Aucune suggestion d’étape complémentaire (dépense ↔ CPAM / mutuelle /
          virement). Choisissez un soin ci-dessous ou créez-en un.
        </Text>
      ) : (
        <>
          {splitSuggestions.visible.map(renderCareSuggestion)}
          <MoreSuggestionsToggle
            count={splitSuggestions.folded.length}
            label="Moins probables"
          >
            {splitSuggestions.folded.map(renderCareSuggestion)}
          </MoreSuggestionsToggle>
        </>
      )}

      <Text style={styles.section}>Dépenses engagées du bénéficiaire actif</Text>
      {caresSorted.map((care) => (
        <Pressable
          key={care.id}
          style={styles.careRow}
          onPress={() => confirmLink(care.id, canBatchLink)}
        >
          <View style={styles.careMain}>
            <Text style={styles.careDate}>
              {formatDisplayDate(care.careDate)}
            </Text>
            <Text style={styles.careTitle}>{care.label}</Text>
            <CarePills
              category={care.category}
              tagLabels={resolveTagLabels(tagVocabulary, care.tags)}
            />
            <Text style={styles.careMeta}>
              {care.practitioner ? `${care.practitioner} · ` : ''}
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
          onPress={() =>
            askLinkConfirm(
              confirm,
              'Créer un soin et rattacher l’opération ?',
              'Le soin et le rattachement ne sont créés qu’après votre confirmation. Le montant CPAM sera la somme des lignes rattachées, retenues négatives comprises.',
              () => {
                createCareFromLine(line.id, createOptions(true));
                finishAfterIds(batchLineIds);
              },
            )
          }
        />
      ) : (
        <PrimaryButton
          label="Créer un soin depuis cette ligne"
          onPress={() =>
            askLinkConfirm(
              confirm,
              'Créer un soin depuis cette ligne ?',
              'Le soin n’est créé qu’après votre confirmation.',
              () => {
                createCareFromLine(line.id, createOptions());
                finishAfterIds([line.id]);
              },
            )
          }
        />
      )}
      {!canBatchLink ? null : (
        <PrimaryButton
          label="Créer un soin depuis cette ligne seule"
          variant="secondary"
          onPress={() =>
            askLinkConfirm(
              confirm,
              'Créer un soin depuis cette ligne seule ?',
              'Le soin n’est créé qu’après votre confirmation.',
              () => {
                createCareFromLine(line.id, createOptions(false));
                finishAfterIds([line.id]);
              },
            )
          }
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
        </>
      )}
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
  summaryDate: {
    fontSize: 22,
    fontWeight: '800',
    color: colors.accent,
    letterSpacing: 0.2,
  },
  summaryDateMissing: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.warning,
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
  createHint: {
    fontSize: 12,
    color: colors.textMuted,
    lineHeight: 17,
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
  careDate: {
    fontSize: 20,
    fontWeight: '800',
    color: colors.accent,
    letterSpacing: 0.2,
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
