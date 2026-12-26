import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { BankTransferSuggestionList } from '@/components/preuves/BankTransferSuggestionList';
import { CareLinkRow } from '@/components/preuves/CareLinkRow';
import { LinkLineSummary } from '@/components/preuves/LinkLineSummary';
import {
  LinkLotBanner,
  LinkProofBanners,
} from '@/components/preuves/LinkProofBanners';
import { MoreSuggestionsToggle } from '@/components/preuves/MoreSuggestionsToggle';
import { RetenueMatchCard } from '@/components/preuves/RetenueMatchCard';
import { ChoiceChips } from '@/components/ui/ChoiceChips';
import { NoticeBanner } from '@/components/ui/NoticeBanner';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { Screen } from '@/components/ui/Screen';
import { TagPicker } from '@/components/soins/TagPicker';
import { careExpenseCategoryLabel } from '@/domain/soin/careExpenseCategory';
import { previewCpamNetAmountCents } from '@/domain/cpam/cpamAttachedAmount';
import { nextRouteAfterLink } from '@/domain/preuves/linkBatchNavigation';
import { useLierPreuve } from '@/hooks/useLierPreuve';
import { useConfirm } from '@/state/ConfirmDialog';
import { colors } from '@/theme/colors';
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

export default function LierPreuveScreen() {
  const params = useLocalSearchParams<{
    lineId: string;
    category?: string | string[];
    careCategory?: string | string[];
    tags?: string | string[];
    tagIds?: string | string[];
  }>();
  const model = useLierPreuve(params);
  const {
    lines,
    batches,
    cpamReimbursements,
    mutualReimbursements,
    tagVocabulary,
    linkLineToCare,
    linkLinesToCare,
    createCareFromLine,
    ensureTag,
    linkBankTransferToCpamReimbursements,
    getLatestQueueContext,
  } = model.store;
  const confirm = useConfirm();
  const [showAllCares, setShowAllCares] = useState(false);

  if (!model.line) {
    return (
      <Screen title="Rattacher" subtitle="Ligne introuvable.">
        <PrimaryButton
          label="Retour"
          onPress={() => router.replace('/(tabs)/preuves')}
        />
      </Screen>
    );
  }

  const line = model.line;
  const {
    batchLineIds,
    canBatchLink,
    hasMoreInBatch,
  } = model;

  function finishAfterIds(ids: string[]) {
    const latestContext = getLatestQueueContext();
    const route = nextRouteAfterLink(
      latestContext.allLines,
      line.batchId,
      ids,
      latestContext,
    );
    if (route.pathname === '/preuves/valider') {
      router.replace(route);
    } else {
      router.replace(route.pathname);
    }
  }

  function linkOne(careId: string) {
    linkLineToCare(line.id, careId);
    model.applyCategoryIfNeeded(careId);
    finishAfterIds([line.id]);
  }

  function linkBatch(careId: string) {
    const ids = batchLineIds.length > 0 ? batchLineIds : [line.id];
    if (ids.length > 1) {
      linkLinesToCare(ids, careId);
    } else {
      linkLineToCare(line.id, careId);
    }
    model.applyCategoryIfNeeded(careId);
    finishAfterIds(ids);
  }

  function confirmLink(careId: string, batch: boolean) {
    const attaching =
      batch && batchLineIds.length > 0
        ? lines.filter((item) => batchLineIds.includes(item.id))
        : [line];
    const existingReimbursement = cpamReimbursements.find(
      (item) => item.careExpenseId === careId,
    );
    const preview = previewCpamNetAmountCents({
      careExpenseId: careId,
      existingLines: lines,
      attaching,
      existingReimbursement,
    });
    const amountHint =
      preview != null
        ? existingReimbursement
          ? ` Le montant CPAM du soin passera de ${centsToEuroLabel(existingReimbursement.amountCents)} à ${centsToEuroLabel(preview)} net (versements moins retenues rattachées).`
          : ` Le montant CPAM du soin sera le net des lignes rattachées, retenues négatives comprises : ${centsToEuroLabel(preview)}.`
        : '';
    askLinkConfirm(
      confirm,
      batch ? 'Rattacher l’opération à ce soin ?' : 'Rattacher cette ligne à ce soin ?',
      `Le rattachement n’est appliqué qu’après votre confirmation. Aucun lien n’est créé en silence.${amountHint}`,
      () => (batch ? linkBatch(careId) : linkOne(careId)),
    );
  }

  return (
    <Screen
      title="Rattacher au soin"
      subtitle="Liez la ligne validée à un soin existant, ou créez le soin manquant."
    >
      <LinkLotBanner
        progress={model.progress}
        hasMoreInBatch={hasMoreInBatch}
      />

      <LinkLineSummary
        line={line}
        lines={lines}
        batches={batches}
        bankTransfers={model.bankTransfers}
        refGroup={model.refGroup}
        priority={model.linePriority}
      />

      <LinkProofBanners
        line={line}
        refGroup={model.refGroup}
        siblingCount={model.siblings.length}
        batchLineCount={batchLineIds.length}
      />

      {model.informationLine ? (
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
          {model.retenueMatch ? (
            <RetenueMatchCard
              match={model.retenueMatch}
              tagVocabulary={tagVocabulary}
              cpamReimbursements={cpamReimbursements}
              mutualReimbursements={mutualReimbursements}
              netPreviewByCareId={model.retenueNetPreviewByCareId}
              uniqueActionLabel={
                canBatchLink
                  ? `Rattacher l’opération (${batchLineIds.length} lignes) à ce soin`
                  : 'Rattacher la retenue à ce soin'
              }
              onSelectCare={(care) => confirmLink(care.id, canBatchLink)}
            />
          ) : (
            <>
              <Text style={styles.section}>Nouveau soin</Text>
              <ChoiceChips
                label="Catégorie"
                value={model.category}
                onChange={model.setCategory}
                options={model.categoryOptions}
              />
              <TagPicker
                vocabulary={tagVocabulary}
                selectedIds={model.tagIds}
                onChange={model.setTagIds}
                onEnsureTag={ensureTag}
                softSuggestions={model.softTagSuggestions}
              />
              <Text style={styles.createHint}>
                Catégorie « {careExpenseCategoryLabel(model.category)} » appliquée à
                la création uniquement (pas au rattachement d’un soin existant).
              </Text>

              {line.proofType === 'virement_banque' ? (
                <BankTransferSuggestionList
                  suggestions={model.bankSuggestions}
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
              {model.suggestions.length === 0 ? (
                <Text style={styles.empty}>
                  Aucune suggestion d’étape complémentaire (dépense ↔ CPAM / mutuelle /
                  virement). Affichez la liste complète des soins ou créez un soin.
                </Text>
              ) : (
                <>
                  {model.splitSuggestions.visible.map((item) => (
                    <CareLinkRow
                      key={`suggest-${item.care.id}`}
                      care={item.care}
                      tagVocabulary={tagVocabulary}
                      cpam={cpamReimbursements.find(
                        (r) => r.careExpenseId === item.care.id,
                      )}
                      mutual={mutualReimbursements.find(
                        (r) => r.careExpenseId === item.care.id,
                      )}
                      reasons={item.reasons}
                      batchLinkCount={canBatchLink ? batchLineIds.length : undefined}
                      onPress={() => confirmLink(item.care.id, canBatchLink)}
                      onBatchPress={() => confirmLink(item.care.id, true)}
                    />
                  ))}
                  <MoreSuggestionsToggle
                    count={model.splitSuggestions.folded.length}
                    label="Moins probables"
                  >
                    {model.splitSuggestions.folded.map((item) => (
                      <CareLinkRow
                        key={`suggest-${item.care.id}`}
                        care={item.care}
                        tagVocabulary={tagVocabulary}
                        cpam={cpamReimbursements.find(
                          (r) => r.careExpenseId === item.care.id,
                        )}
                        mutual={mutualReimbursements.find(
                          (r) => r.careExpenseId === item.care.id,
                        )}
                        reasons={item.reasons}
                        batchLinkCount={
                          canBatchLink ? batchLineIds.length : undefined
                        }
                        onPress={() => confirmLink(item.care.id, canBatchLink)}
                        onBatchPress={() => confirmLink(item.care.id, true)}
                      />
                    ))}
                  </MoreSuggestionsToggle>
                </>
              )}
            </>
          )}

          {model.caresSorted.length > 0 ? (
            <>
              <PrimaryButton
                label={
                  showAllCares
                    ? 'Masquer la liste complète des soins'
                    : `Afficher la liste complète des soins (${model.caresSorted.length})`
                }
                variant="secondary"
                onPress={() => setShowAllCares((prev) => !prev)}
              />
              {showAllCares ? (
                <>
                  <Text style={styles.section}>
                    Dépenses engagées du bénéficiaire actif
                  </Text>
                  {model.caresSorted.map((care) => (
                    <CareLinkRow
                      key={care.id}
                      care={care}
                      tagVocabulary={tagVocabulary}
                      cpam={cpamReimbursements.find(
                        (r) => r.careExpenseId === care.id,
                      )}
                      mutual={mutualReimbursements.find(
                        (r) => r.careExpenseId === care.id,
                      )}
                      onPress={() => confirmLink(care.id, canBatchLink)}
                    />
                  ))}
                </>
              ) : null}
            </>
          ) : null}

          {model.retenueMatch && !canBatchLink ? null : canBatchLink ? (
            <PrimaryButton
              label={`Créer un soin et rattacher l’opération (${batchLineIds.length} lignes)`}
              onPress={() =>
                askLinkConfirm(
                  confirm,
                  'Créer un soin et rattacher l’opération ?',
                  'Le soin et le rattachement ne sont créés qu’après votre confirmation. Le montant CPAM sera la somme des lignes rattachées, retenues négatives comprises.',
                  () => {
                    createCareFromLine(line.id, model.createOptions(true));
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
                    createCareFromLine(line.id, model.createOptions());
                    finishAfterIds([line.id]);
                  },
                )
              }
            />
          )}
          {!canBatchLink || model.retenueMatch ? null : (
            <PrimaryButton
              label="Créer un soin depuis cette ligne seule"
              variant="secondary"
              onPress={() =>
                askLinkConfirm(
                  confirm,
                  'Créer un soin depuis cette ligne seule ?',
                  'Le soin n’est créé qu’après votre confirmation.',
                  () => {
                    createCareFromLine(line.id, model.createOptions(false));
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
});
