import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { ActiveBeneficiaryPicker } from '@/components/ActiveBeneficiaryPicker';
import { ChoiceChips } from '@/components/ChoiceChips';
import { NoticeBanner } from '@/components/NoticeBanner';
import { PrimaryButton } from '@/components/PrimaryButton';
import { Screen } from '@/components/Screen';
import {
  beneficiaryDisplayName,
  filterRowsForActiveBeneficiary,
} from '@/domain/beneficiary';
import { countDuplicateDrafts } from '@/domain/duplicateProof';
import {
  CARE_IMPORT_OPTIONS,
  careCategoryLabel,
  type CareImportCategory,
} from '@/domain/careCategory';
import { detectImportKind, type ImportKind } from '@/import/detectImport';
import { fetchArrayBuffer, parseExcelBuffer } from '@/import/parseExcel';
import { parsePdfBuffer } from '@/import/parsePdf';
import { runOcrOnImages } from '@/ocr/runOcr';
import { useConfirm } from '@/state/ConfirmDialog';
import { useProofStore } from '@/state/ProofStore';
import { colors } from '@/theme/colors';
import {
  PROOF_TYPE_LABELS,
  PROOF_TYPES,
  type LineExtractionSource,
  type ProofSourceKind,
  type ProofType,
} from '@/types/preuve';

const isWeb = Platform.OS === 'web';

type PendingKind = Exclude<ImportKind, 'unknown'>;

type PendingFile = {
  id: string;
  kind: PendingKind;
  uri: string;
  fileName?: string;
};

const KIND_LABEL: Record<PendingKind, string> = {
  image: 'Image',
  excel: 'Tableur',
  pdf: 'PDF',
};

const KIND_BADGE: Record<Exclude<PendingKind, 'image'>, string> = {
  excel: 'XLS',
  pdf: 'PDF',
};

function uniqueSourceKind(kinds: PendingKind[]): ProofSourceKind | undefined {
  const set = new Set(kinds);
  if (set.size !== 1) {
    return undefined;
  }
  return [...set][0];
}

function mixedNote(kinds: PendingKind[]): string | undefined {
  const set = new Set(kinds);
  if (set.size <= 1) {
    return undefined;
  }
  const parts: string[] = [];
  if (set.has('image')) parts.push('image');
  if (set.has('excel')) parts.push('Excel');
  if (set.has('pdf')) parts.push('PDF');
  return `Import mixte ${parts.join(' + ')}`;
}

type FileFailure = {
  fileName: string;
  reason: string;
};

function formatFileFailures(failures: FileFailure[]): string {
  return failures
    .map((failure) => `• ${failure.fileName} — ${failure.reason}`)
    .join('\n');
}

function composeBatchNote(
  kinds: PendingKind[],
  failures: FileFailure[],
): string | undefined {
  const parts: string[] = [];
  const mixed = mixedNote(kinds);
  if (mixed) {
    parts.push(mixed);
  }
  if (failures.length > 0) {
    parts.push(
      `Échecs partiels (${failures.length}) :\n${formatFileFailures(failures)}`,
    );
  }
  return parts.length > 0 ? parts.join('\n') : undefined;
}

export default function AjouterPreuveScreen() {
  const {
    createBatchWithLines,
    beneficiaries,
    activeBeneficiary,
    activeBeneficiaryId,
    lines,
  } = useProofStore();
  const confirm = useConfirm();
  const [proofType, setProofType] = useState<ProofType>('releve_cpam');
  const [careCategory, setCareCategory] =
    useState<CareImportCategory>('consultation');
  const [files, setFiles] = useState<PendingFile[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const careLabel = careCategoryLabel(careCategory);

  function appendFiles(next: PendingFile[]) {
    setFiles((prev) => [...prev, ...next]);
  }

  async function pickImportFiles() {
    setError(null);
    const result = await DocumentPicker.getDocumentAsync({
      multiple: true,
      copyToCacheDirectory: true,
      type: [
        'image/*',
        'application/pdf',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'application/vnd.ms-excel',
      ],
    });

    if (result.canceled || !result.assets?.length) {
      return;
    }

    const next: PendingFile[] = [];
    const rejected: string[] = [];
    for (const [index, asset] of result.assets.entries()) {
      const kind = detectImportKind({
        fileName: asset.name,
        mimeType: asset.mimeType,
        uri: asset.uri,
      });
      if (kind === 'unknown') {
        rejected.push(asset.name || 'fichier');
        continue;
      }
      next.push({
        id: `file-${Date.now()}-${index}`,
        kind,
        uri: asset.uri,
        fileName: asset.name || undefined,
      });
    }
    if (rejected.length > 0) {
      setError(
        `Format non reconnu : ${rejected.join(', ')}. Utilisez image, Excel (.xlsx / .xls) ou PDF.`,
      );
    }
    if (next.length > 0) {
      appendFiles(next);
    }
  }

  async function pickCamera() {
    setError(null);
    if (isWeb) {
      setError(
        'Sur le navigateur, utilisez Importer. La caméra web n’est pas fiable pour ce MVP.',
      );
      return;
    }

    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      setError('Permission caméra refusée.');
      return;
    }

    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ['images'],
      quality: 1,
    });
    if (result.canceled) {
      return;
    }

    appendFiles(
      result.assets.map((asset, index) => ({
        id: `cam-${Date.now()}-${index}`,
        kind: 'image' as const,
        uri: asset.uri,
        fileName: asset.fileName ?? undefined,
      })),
    );
  }

  function removeFile(id: string) {
    setFiles((prev) => prev.filter((file) => file.id !== id));
  }

  async function launchExtraction() {
    if (files.length === 0) {
      setError('Ajoutez au moins une image, un Excel ou un PDF.');
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const drafts: {
        proofType: ProofType;
        date?: string;
        amountCents?: number;
        label?: string;
        reference?: string;
        natureCode?: string;
        beneficiaryId?: string;
        rawText?: string;
        confidence: number;
        ocrSource: LineExtractionSource;
      }[] = [];

      const imageFiles = files.filter((file) => file.kind === 'image');
      const excelFiles = files.filter((file) => file.kind === 'excel');
      const pdfFiles = files.filter((file) => file.kind === 'pdf');

      const activeName = activeBeneficiary
        ? beneficiaryDisplayName(activeBeneficiary)
        : 'bénéficiaire actif';

      if (imageFiles.length > 0) {
        const ocrResults = await runOcrOnImages(
          imageFiles.map((file) => file.uri),
          proofType,
          careCategory,
        );
        const kept = filterRowsForActiveBeneficiary(
          ocrResults,
          activeBeneficiary,
          beneficiaries,
        );
        for (const result of kept) {
          drafts.push({
            proofType,
            date: result.date,
            amountCents: result.amountCents,
            label: result.label,
            reference: result.reference,
            natureCode: result.natureCode,
            beneficiaryId: activeBeneficiaryId,
            rawText: result.rawText,
            confidence: result.confidence,
            ocrSource: result.ocrSource,
          });
        }
      }

      const fileFailures: FileFailure[] = [];
      const successFileNames: string[] = [];

      for (const excel of excelFiles) {
        const fileName = excel.fileName ?? 'fichier Excel';
        try {
          const buffer = await fetchArrayBuffer(excel.uri);
          const rows = parseExcelBuffer(buffer, proofType, careCategory);
          if (rows.length === 0) {
            fileFailures.push({
              fileName,
              reason: `Aucune ligne ${careLabel.toLowerCase()} exploitable`,
            });
            continue;
          }
          const kept = filterRowsForActiveBeneficiary(
            rows,
            activeBeneficiary,
            beneficiaries,
            (row) => row.beneficiaryText,
          );
          if (kept.length === 0) {
            fileFailures.push({
              fileName,
              reason: `Aucune ligne ${careLabel.toLowerCase()} pour ${activeName}`,
            });
            continue;
          }
          for (const row of kept) {
            drafts.push({
              proofType,
              date: row.date,
              amountCents: row.amountCents,
              label: row.label,
              reference: row.reference,
              natureCode: row.natureCode,
              beneficiaryId: activeBeneficiaryId,
              rawText: row.rawText,
              confidence: row.confidence,
              ocrSource: row.ocrSource,
            });
          }
          successFileNames.push(fileName);
        } catch (err) {
          fileFailures.push({
            fileName,
            reason:
              err instanceof Error ? err.message : 'Échec de lecture Excel',
          });
        }
      }

      for (const pdf of pdfFiles) {
        const fileName = pdf.fileName ?? 'fichier PDF';
        try {
          const buffer = await fetchArrayBuffer(pdf.uri);
          const rows = await parsePdfBuffer(buffer, proofType, careCategory);
          if (rows.length === 0) {
            fileFailures.push({
              fileName,
              reason: `Aucune ligne ${careLabel.toLowerCase()} (scan sans texte, ou hors catégorie ?). Exportez en image ou utilisez un PDF avec couche texte`,
            });
            continue;
          }
          const kept = filterRowsForActiveBeneficiary(
            rows,
            activeBeneficiary,
            beneficiaries,
          );
          if (kept.length === 0) {
            fileFailures.push({
              fileName,
              reason: `Aucune ligne ${careLabel.toLowerCase()} pour ${activeName}`,
            });
            continue;
          }
          for (const row of kept) {
            drafts.push({
              proofType,
              date: row.date,
              amountCents: row.amountCents,
              label: row.label,
              reference: row.reference,
              natureCode: row.natureCode,
              beneficiaryId: activeBeneficiaryId,
              rawText: row.rawText,
              confidence: row.confidence,
              ocrSource: row.ocrSource,
            });
          }
          successFileNames.push(fileName);
        } catch (err) {
          fileFailures.push({
            fileName,
            reason:
              err instanceof Error ? err.message : 'Échec de lecture PDF',
          });
        }
      }

      const hasImageDrafts = drafts.some(
        (draft) =>
          draft.ocrSource === 'native' || draft.ocrSource === 'fallback',
      );
      if (hasImageDrafts) {
        for (const image of imageFiles) {
          if (image.fileName) {
            successFileNames.push(image.fileName);
          }
        }
      }

      if (drafts.length === 0) {
        if (fileFailures.length > 0) {
          throw new Error(
            `Aucun fichier exploitable.\n${formatFileFailures(fileFailures)}`,
          );
        }
        throw new Error(
          `Aucune ligne ${careLabel.toLowerCase()} pour ${activeName}. Changez de catégorie (Consultation / Pharmacie), de bénéficiaire actif, ou vérifiez le fichier.`,
        );
      }

      const kinds = files.map((file) => file.kind);
      const sourceKind = uniqueSourceKind(kinds);
      const sourceFileNames =
        successFileNames.length > 0
          ? successFileNames
          : files
              .map((file) => file.fileName)
              .filter((name): name is string => Boolean(name));

      const duplicateCount = countDuplicateDrafts(
        drafts.map((draft) => ({
          date: draft.date,
          amountCents: draft.amountCents,
          label: draft.label,
          reference: draft.reference,
          beneficiaryId: draft.beneficiaryId ?? activeBeneficiaryId,
        })),
        lines,
        activeBeneficiaryId,
      );

      if (duplicateCount > 0) {
        const proceed = await confirm({
          title: `${duplicateCount} doublon(s) détecté(s)`,
          message: `Même date + montant + intitulé (normalisé) pour ${activeName}. L’import n’est pas bloqué : à la validation vous pourrez ignorer chaque doublon ou le conserver volontairement.`,
          tone: 'edit',
          confirmLabel: 'Continuer vers la validation',
          cancelLabel: 'Annuler l’import',
        });
        if (!proceed) {
          return;
        }
      }

      // Les URI / octets ne sont pas persistés — uniquement noms de fichiers.
      const { lineIds } = createBatchWithLines({
        proofType,
        drafts,
        sourceKind,
        sourceFileNames:
          sourceFileNames.length > 0 ? sourceFileNames : undefined,
        note: composeBatchNote(kinds, fileFailures),
      });

      const firstLineId = lineIds[0];
      if (firstLineId) {
        router.replace({
          pathname: '/preuves/valider',
          params: {
            lineId: firstLineId,
            ...(fileFailures.length > 0
              ? { importFailures: formatFileFailures(fileFailures) }
              : {}),
          },
        });
      } else {
        router.replace('/(tabs)/preuves');
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Échec de l'extraction. Réessayez ou corrigez manuellement.",
      );
    } finally {
      setBusy(false);
    }
  }

  const imageCount = files.filter((file) => file.kind === 'image').length;
  const excelCount = files.filter((file) => file.kind === 'excel').length;
  const pdfCount = files.filter((file) => file.kind === 'pdf').length;

  const extractLabel =
    files.length === 0
      ? 'Extraire'
      : imageCount > 0 && excelCount === 0 && pdfCount === 0
        ? "Lancer l'OCR"
        : excelCount > 0 && imageCount === 0 && pdfCount === 0
          ? 'Lire le Excel'
          : pdfCount > 0 && imageCount === 0 && excelCount === 0
            ? 'Lire le PDF'
            : 'Extraire';

  return (
    <Screen
      title="Ajouter une preuve"
      subtitle="Choisir Consultation ou Pharmacie, puis importer (image / Excel / PDF)."
    >
      <ActiveBeneficiaryPicker />
      <ChoiceChips
        label="Catégorie à importer"
        options={CARE_IMPORT_OPTIONS}
        value={careCategory}
        onChange={setCareCategory}
      />
      <NoticeBanner
        tone="info"
        title="Images, Excel et PDF"
        message={`Mode ${careLabel} : Pharmacie = codes PH*/HD*/HDR/FRT… ; Consultation = G, CS, etc. Même réf CPAM = même opération. Filtrage aussi sur le bénéficiaire actif.`}
      />

      <Text style={styles.section}>Type de preuve</Text>
      <View style={styles.typeGrid}>
        {PROOF_TYPES.map((type) => {
          const selected = type === proofType;
          return (
            <Pressable
              key={type}
              onPress={() => setProofType(type)}
              style={[styles.typeChip, selected && styles.typeChipSelected]}
            >
              <Text
                style={[
                  styles.typeChipText,
                  selected && styles.typeChipTextSelected,
                ]}
              >
                {PROOF_TYPE_LABELS[type]}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.actionsRow}>
        <View style={styles.actionFlex}>
          <PrimaryButton
            label="Importer"
            variant="secondary"
            onPress={() => {
              void pickImportFiles();
            }}
          />
        </View>
        {!isWeb ? (
          <View style={styles.actionFlex}>
            <PrimaryButton
              label="Caméra"
              variant="secondary"
              onPress={() => {
                void pickCamera();
              }}
            />
          </View>
        ) : null}
      </View>

      {files.length > 0 ? (
        <View style={styles.fileList}>
          {files.map((file) => (
            <View key={file.id} style={styles.fileRow}>
              {file.kind === 'image' ? (
                <Image source={{ uri: file.uri }} style={styles.preview} />
              ) : (
                <View style={styles.fileBadge}>
                  <Text style={styles.fileBadgeText}>
                    {KIND_BADGE[file.kind]}
                  </Text>
                </View>
              )}
              <View style={styles.fileMeta}>
                <Text style={styles.fileName} numberOfLines={2}>
                  {file.fileName ?? KIND_LABEL[file.kind]}
                </Text>
                <Text style={styles.fileKind}>
                  {KIND_LABEL[file.kind]} — aperçu local
                </Text>
              </View>
              <Pressable onPress={() => removeFile(file.id)} hitSlop={8}>
                <Text style={styles.remove}>Retirer</Text>
              </Pressable>
            </View>
          ))}
          <Text style={styles.hint}>
            {[
              imageCount > 0 ? `${imageCount} image(s)` : null,
              excelCount > 0 ? `${excelCount} Excel` : null,
              pdfCount > 0 ? `${pdfCount} PDF` : null,
            ]
              .filter(Boolean)
              .join(' · ')}
            {' — non conservé(s) après extraction.'}
          </Text>
        </View>
      ) : (
        <Text style={styles.hint}>
          Aucun fichier pour l&apos;instant. Importez une ou plusieurs images
          (OCR), Excel ou PDF textuels — colonnes / texte date · montant ·
          intitulé.
        </Text>
      )}

      {error ? <Text style={styles.error}>{error}</Text> : null}

      {busy ? (
        <View style={styles.busy}>
          <ActivityIndicator color={colors.accent} />
          <Text style={styles.hint}>Extraction en cours…</Text>
        </View>
      ) : (
        <PrimaryButton
          label={extractLabel}
          onPress={() => {
            void launchExtraction();
          }}
          disabled={files.length === 0}
        />
      )}

      <PrimaryButton
        label="Retour"
        variant="secondary"
        onPress={() => router.back()}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.text,
  },
  typeGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  typeChip: {
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  typeChipSelected: {
    borderColor: colors.accent,
    backgroundColor: colors.accentSoft,
  },
  typeChipText: {
    fontSize: 13,
    color: colors.textMuted,
    fontWeight: '600',
  },
  typeChipTextSelected: {
    color: colors.accent,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  actionFlex: {
    flex: 1,
  },
  fileList: {
    gap: 10,
  },
  fileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    padding: 10,
  },
  preview: {
    width: 56,
    height: 56,
    borderRadius: 10,
    backgroundColor: colors.border,
  },
  fileBadge: {
    width: 56,
    height: 56,
    borderRadius: 10,
    backgroundColor: colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fileBadgeText: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.accent,
  },
  fileMeta: {
    flex: 1,
    gap: 2,
  },
  fileName: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text,
  },
  fileKind: {
    fontSize: 12,
    color: colors.textMuted,
  },
  remove: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.danger,
  },
  hint: {
    fontSize: 13,
    lineHeight: 19,
    color: colors.textMuted,
  },
  error: {
    fontSize: 14,
    lineHeight: 20,
    color: colors.danger,
  },
  busy: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
});
