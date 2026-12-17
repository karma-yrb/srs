import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { FieldEditor } from '@/components/FieldEditor';
import { NoticeBanner } from '@/components/NoticeBanner';
import { PrimaryButton } from '@/components/PrimaryButton';
import { Screen } from '@/components/Screen';
import { formatReferenceMeta } from '@/domain/cpamMatching';
import {
  describeDuplicateMatch,
  findDuplicateLines,
} from '@/domain/duplicateProof';
import {
  batchValidationProgress,
  nextPendingValidationInBatch,
} from '@/domain/validationQueue';
import { useConfirm } from '@/state/ConfirmDialog';
import { useProofStore } from '@/state/ProofStore';
import { colors } from '@/theme/colors';
import { PROOF_TYPE_LABELS, type ExtractedLine } from '@/types/preuve';
import {
  DATE_FIELD_LABEL,
  formatDisplayDate,
  toInputDate,
  toStorageDate,
} from '@/utils/date';
import {
  centsToEuroLabel,
  centsToInput,
  euroInputToCents,
} from '@/utils/money';

/** Après une ligne du lot : enchaîne la suivante à valider, sinon retour Preuves. */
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

export default function ValiderOcrScreen() {
  const { lineId, importFailures } = useLocalSearchParams<{
    lineId: string;
    importFailures?: string | string[];
  }>();
  const {
    lines,
    batches,
    activeBeneficiaryId,
    confirmLineValidation,
    ignoreLine,
    deleteLine,
  } = useProofStore();
  const confirm = useConfirm();
  const line = useMemo(
    () => lines.find((item) => item.id === lineId),
    [lineId, lines],
  );
  const importFailuresText = useMemo(() => {
    if (typeof importFailures === 'string' && importFailures.trim()) {
      return importFailures.trim();
    }
    if (Array.isArray(importFailures)) {
      const joined = importFailures.filter(Boolean).join('\n').trim();
      return joined || undefined;
    }
    return undefined;
  }, [importFailures]);
  const batchFailureNote = useMemo(() => {
    if (!line) {
      return undefined;
    }
    const batch = batches.find((item) => item.id === line.batchId);
    const note = batch?.note?.trim();
    if (!note || !note.includes('Échecs partiels')) {
      return undefined;
    }
    return note;
  }, [batches, line]);
  const partialImportMessage = importFailuresText ?? batchFailureNote;
  const progress = useMemo(
    () => (line ? batchValidationProgress(lines, line) : null),
    [line, lines],
  );

  const [date, setDate] = useState(toInputDate(line?.date));
  const [amount, setAmount] = useState(centsToInput(line?.amountCents));
  const [label, setLabel] = useState(line?.label ?? '');
  const [reference, setReference] = useState(line?.reference ?? '');
  const [formLineId, setFormLineId] = useState(lineId);

  // Remise à zéro des champs à chaque ligne du lot (même écran, lineId qui change).
  if (lineId !== formLineId) {
    setFormLineId(lineId);
    const nextLine = lines.find((item) => item.id === lineId);
    setDate(toInputDate(nextLine?.date));
    setAmount(centsToInput(nextLine?.amountCents));
    setLabel(nextLine?.label ?? '');
    setReference(nextLine?.reference ?? '');
  }

  const amountCents = euroInputToCents(amount);
  const duplicates = useMemo(() => {
    if (!line) {
      return [];
    }
    return findDuplicateLines(
      {
        date,
        amountCents,
        label,
        reference,
        beneficiaryId: line.beneficiaryId ?? activeBeneficiaryId,
      },
      lines,
      {
        excludeLineId: line.id,
        fallbackBeneficiaryId: activeBeneficiaryId,
      },
    );
  }, [activeBeneficiaryId, amountCents, date, label, line, lines, reference]);

  const hasDuplicate = duplicates.length > 0;
  const duplicateSummary = duplicates
    .slice(0, 3)
    .map(describeDuplicateMatch)
    .join(' · ');

  if (!line) {
    return (
      <Screen title="Validation OCR" subtitle="Ligne introuvable.">
        <PrimaryButton
          label="Retour aux preuves"
          onPress={() => router.replace('/(tabs)/preuves')}
        />
      </Screen>
    );
  }

  const currentLine = line;
  const hasMoreInBatch =
    nextPendingValidationInBatch(lines, currentLine.batchId, currentLine.id) !=
    null;

  function saveAndContinue(goToLink: boolean) {
    const patch = {
      date: toStorageDate(date) || undefined,
      amountCents,
      label: label || undefined,
      reference: reference || undefined,
    };

    const runValidation = () => {
      // Patch + purge rawText en une seule mise à jour (minimisation).
      // Les deux boutons font la même validation ; seul l’écran suivant change.
      confirmLineValidation(currentLine.id, patch);
      if (goToLink) {
        router.replace({
          pathname: '/preuves/lier',
          params: { lineId: currentLine.id },
        });
        return;
      }
      // Sans lier : enchaîne la prochaine ligne du lot, pas un saut aux résultats.
      continueBatchOrPreuves(lines, currentLine.batchId, currentLine.id);
    };

    if (hasDuplicate) {
      void confirm({
        title: 'Doublon détecté — conserver quand même ?',
        message: `Même date, montant et intitulé qu’une preuve déjà connue pour ce bénéficiaire (${duplicates.length}) : ${duplicateSummary}. La validation n’est pas bloquée : vous pouvez conserver cette ligne volontairement.`,
        tone: 'edit',
        confirmLabel: 'Conserver quand même',
        cancelLabel: 'Annuler',
      }).then((ok) => {
        if (ok) {
          runValidation();
        }
      });
      return;
    }

    void confirm({
      title: goToLink
        ? 'Valider puis lier à un soin ?'
        : 'Valider sans lier (à classer) ?',
      message: goToLink
        ? 'Enregistre date, montant et intitulé (le texte source est effacé), puis ouvre l’écran pour rattacher cette ligne à un soin existant ou en créer un.'
        : hasMoreInBatch
          ? 'Enregistre date, montant et intitulé (le texte source est effacé), place la ligne dans « à classer », puis enchaîne la ligne suivante du même lot.'
          : 'Enregistre date, montant et intitulé (le texte source est effacé) et place la ligne dans la file « à classer ». Vous pourrez la rattacher à un soin plus tard depuis Preuves.',
      tone: 'primary',
      confirmLabel: 'Valider',
    }).then((ok) => {
      if (!ok) {
        return;
      }
      runValidation();
    });
  }

  function askIgnoreDuplicate() {
    void confirm({
      title: 'Ignorer ce doublon ?',
      message: hasMoreInBatch
        ? 'La ligne sera écartée (statut ignorée). Les preuves déjà enregistrées ne sont pas modifiées. La validation enchaînera sur la ligne suivante du lot.'
        : 'La ligne sera écartée de la file (statut ignorée). Les preuves déjà enregistrées ne sont pas modifiées. Vous pourrez toujours importer à nouveau plus tard.',
      tone: 'danger',
      confirmLabel: 'Ignorer le doublon',
      cancelLabel: 'Annuler',
    }).then((ok) => {
      if (!ok) {
        return;
      }
      ignoreLine(currentLine.id);
      continueBatchOrPreuves(lines, currentLine.batchId, currentLine.id);
    });
  }

  /** Retire la ligne du flux sans la conserver comme opération / preuve. */
  function askDiscardLine() {
    void confirm({
      title: 'Écarter cette ligne ?',
      message: hasMoreInBatch
        ? 'La ligne sera retirée du lot sans être enregistrée comme opération. Aucune preuve ni soin ne sera créé. La validation enchaînera sur la ligne suivante du lot.'
        : 'La ligne sera retirée du flux sans être enregistrée comme opération. Aucune preuve ni soin ne sera créé. Retour à Preuves ensuite.',
      tone: 'danger',
      confirmLabel: 'Écarter',
      cancelLabel: 'Annuler',
    }).then((ok) => {
      if (!ok) {
        return;
      }
      const batchId = currentLine.batchId;
      const excludedId = currentLine.id;
      deleteLine(excludedId);
      continueBatchOrPreuves(lines, batchId, excludedId);
    });
  }

  const sourceLabel =
    currentLine.ocrSource === 'excel'
      ? 'Excel'
      : currentLine.ocrSource === 'pdf'
        ? 'PDF'
        : currentLine.ocrSource === 'fallback'
          ? 'OCR'
          : 'native';

  return (
    <Screen
      title="Valider l'extraction"
      subtitle="Corrigez date, montant et intitulé avant enregistrement (validation humaine obligatoire)."
    >
      {currentLine.ocrSource === 'excel' ? (
        <NoticeBanner
          tone="info"
          title="Import Excel"
          message="Lignes lues depuis un classeur (.xlsx / .xls). Seuls date, montant et intitulé seront conservés après validation."
        />
      ) : null}

      {currentLine.ocrSource === 'pdf' ? (
        <NoticeBanner
          tone="info"
          title="Import PDF"
          message="Texte extrait d’un PDF. Seuls date, montant et intitulé seront conservés après validation. Les scans sans couche texte ne sont pas lus."
        />
      ) : null}

      {partialImportMessage ? (
        <NoticeBanner
          tone="warning"
          title="Certains fichiers n’ont pas pu être lus"
          message={`Les lignes des fichiers OK sont conservées. Échecs :\n${partialImportMessage}`}
        />
      ) : null}

      {progress && progress.total > 1 ? (
        <NoticeBanner
          tone="info"
          title={`Lot multi-lignes · ${progress.current} / ${progress.total}`}
          message={
            hasMoreInBatch
              ? `Encore ${progress.remainingToValidate - 1} autre(s) ligne(s) à valider dans ce lot après celle-ci. Chaque ligne est traitée une par une (lier, sans lier, ou écarter) avant le retour à Preuves.`
              : 'Dernière ligne à valider de ce lot. Après cette étape, retour à Preuves.'
          }
        />
      ) : null}

      <NoticeBanner
        tone="info"
        title="Minimisation des données"
        message="Après validation : date, montant, intitulé, réf CPAM, code nature, type, lien soin et id bénéficiaire. Pas de texte brut ni de fichier source."
      />

      {hasDuplicate ? (
        <NoticeBanner
          tone="warning"
          title={`Doublon détecté (${duplicates.length})`}
          message={`Même date + montant + intitulé (normalisé) pour ce bénéficiaire. Ex. : ${duplicateSummary}. Vous pouvez ignorer cette ligne ou la conserver volontairement — rien n’est bloqué en silence.`}
        />
      ) : null}

      <View style={styles.metaBox}>
        <Text style={styles.metaTitle}>
          {PROOF_TYPE_LABELS[currentLine.proofType]}
          {hasDuplicate ? ' · Doublon' : ''}
        </Text>
        <Text style={styles.metaDate}>
          Date de l&apos;opération :{' '}
          {formatDisplayDate(date || currentLine.date)}
        </Text>
        <Text style={styles.metaText}>
          Source : {sourceLabel} · confiance{' '}
          {Math.round(currentLine.confidence * 100)}%
          {currentLine.amountCents != null
            ? ` · brut ${centsToEuroLabel(currentLine.amountCents)}`
            : ''}
        </Text>
        {formatReferenceMeta(currentLine.reference, currentLine.natureCode) ? (
          <Text style={styles.metaText}>
            Opération :{' '}
            {formatReferenceMeta(currentLine.reference, currentLine.natureCode)}
          </Text>
        ) : null}
      </View>

      {amountCents == null || amountCents <= 0 ? (
        <NoticeBanner
          tone="warning"
          title="Montant non extrait"
          message={
            currentLine.proofType === 'paiement_soin'
              ? 'Aucun montant n’a été lu sur cette ligne. Saisissez le montant payé avant de valider, sinon le soin restera « montant payé non renseigné ».'
              : 'Aucun montant n’a été lu sur cette ligne. Saisissez-le avant de valider si vous le connaissez.'
          }
        />
      ) : null}

      {!reference.trim() ? (
        <NoticeBanner
          tone="info"
          title="Réf liquidation CPAM non extraite"
          message="Sur un relevé assuré Ameli, la ligne « réf 0010 … » identifie la liquidation. Elle regroupe pharmacie/honoraires (même opération) et sert au rapprochement ticket ↔ relevé CPAM. Optionnelle ici : saisissez-la si vous la voyez sur la preuve, sinon laissez vide."
        />
      ) : null}

      <FieldEditor
        label={DATE_FIELD_LABEL}
        value={date}
        onChangeText={setDate}
        placeholder="JJ/MM/AAAA"
      />
      <FieldEditor
        label="Montant (€)"
        value={amount}
        onChangeText={setAmount}
        keyboardType="decimal-pad"
        placeholder="Saisir le montant"
      />
      <FieldEditor label="Intitulé" value={label} onChangeText={setLabel} />
      <FieldEditor
        label="Réf liquidation CPAM (rapprochement)"
        value={reference}
        onChangeText={setReference}
        placeholder="Saisir la réf CPAM"
      />
      {currentLine.natureCode ? (
        <Text style={styles.natureHint}>
          Code nature : {currentLine.natureCode} (classifie l’acte ; la réf
          ci-dessus regroupe la même opération / le même médecin ou pharmacie).
        </Text>
      ) : null}

      {currentLine.rawText ? (
        <View style={styles.rawBox}>
          <Text style={styles.rawLabel}>
            Texte source (temporaire — non conservé après validation)
          </Text>
          <Text style={styles.rawText}>{currentLine.rawText}</Text>
        </View>
      ) : null}

      {hasDuplicate ? (
        <>
          <Text style={styles.actionsIntro}>
            Doublon signalé clairement : ignorez-le, validez pour le conserver
            volontairement, ou écartez-le du lot sans l’enregistrer.
          </Text>
          <PrimaryButton
            label="Ignorer ce doublon"
            variant="danger"
            onPress={askIgnoreDuplicate}
          />
        </>
      ) : (
        <Text style={styles.actionsIntro}>
          Valider enregistre date, montant et intitulé (texte source effacé).
          Écarter retire la ligne du flux sans la conserver comme opération :
        </Text>
      )}

      <PrimaryButton
        label={
          hasDuplicate
            ? 'Conserver puis lier à un soin'
            : 'Valider puis lier à un soin'
        }
        onPress={() => saveAndContinue(true)}
      />
      <Text style={styles.actionHint}>
        {hasDuplicate
          ? 'Confirme le doublon, enregistre la ligne, puis ouvre le rattachement à un soin.'
          : 'Enchaîne vers l’écran de rattachement : soin existant, création d’un soin, ou « plus tard ».'}
      </Text>

      <PrimaryButton
        label={
          hasDuplicate
            ? 'Conserver sans lier (à classer)'
            : 'Valider sans lier (à classer)'
        }
        variant="secondary"
        onPress={() => saveAndContinue(false)}
      />
      <Text style={styles.actionHint}>
        {hasDuplicate
          ? hasMoreInBatch
            ? 'Confirme le doublon, place la ligne « à classer », puis enchaîne la ligne suivante du lot.'
            : 'Confirme le doublon et place la ligne dans la file « à classer ».'
          : hasMoreInBatch
            ? 'Place la ligne « à classer », puis enchaîne automatiquement la ligne suivante du même lot.'
            : 'Remet la ligne dans la file « à classer » de Preuves, pour la lier plus tard.'}
      </Text>

      <PrimaryButton
        label="Écarter"
        variant="danger"
        onPress={askDiscardLine}
      />
      <Text style={styles.actionHint}>
        {hasMoreInBatch
          ? 'Retire cette ligne du lot sans l’enregistrer, puis enchaîne la suivante.'
          : 'Retire cette ligne du flux sans l’enregistrer comme opération.'}
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  metaBox: {
    backgroundColor: colors.accentSoft,
    borderRadius: 14,
    padding: 14,
    gap: 4,
  },
  metaTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.accent,
  },
  metaDate: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.text,
  },
  metaText: {
    fontSize: 13,
    color: colors.textMuted,
  },
  natureHint: {
    fontSize: 12,
    lineHeight: 17,
    color: colors.textMuted,
    marginTop: -4,
  },
  rawBox: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    padding: 14,
    gap: 6,
  },
  rawLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textMuted,
  },
  rawText: {
    fontSize: 13,
    lineHeight: 19,
    color: colors.text,
  },
  actionsIntro: {
    marginTop: 8,
    fontSize: 13,
    lineHeight: 19,
    color: colors.textMuted,
  },
  actionHint: {
    marginTop: -4,
    marginBottom: 4,
    fontSize: 12,
    lineHeight: 17,
    color: colors.textMuted,
  },
});
