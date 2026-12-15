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
import { NoticeBanner } from '@/components/NoticeBanner';
import { PrimaryButton } from '@/components/PrimaryButton';
import { Screen } from '@/components/Screen';
import { detectImportKind } from '@/import/detectImport';
import { fetchArrayBuffer, parseExcelBuffer } from '@/import/parseExcel';
import { runOcrOnImages } from '@/ocr/runOcr';
import { useProofStore } from '@/state/ProofStore';
import { colors } from '@/theme/colors';
import {
  PROOF_TYPE_LABELS,
  PROOF_TYPES,
  type ProofSourceKind,
  type ProofType,
} from '@/types/preuve';

const isWeb = Platform.OS === 'web';

type PendingFile = {
  id: string;
  kind: 'image' | 'excel';
  uri: string;
  fileName?: string;
};

export default function AjouterPreuveScreen() {
  const { createBatchWithLines } = useProofStore();
  const [proofType, setProofType] = useState<ProofType>('releve_cpam');
  const [files, setFiles] = useState<PendingFile[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'application/vnd.ms-excel',
      ],
    });

    if (result.canceled || !result.assets?.length) {
      return;
    }

    const next: PendingFile[] = [];
    for (const [index, asset] of result.assets.entries()) {
      const kind = detectImportKind({
        fileName: asset.name,
        mimeType: asset.mimeType,
        uri: asset.uri,
      });
      if (kind === 'unknown') {
        setError(
          `Format non reconnu : ${asset.name || 'fichier'}. Utilisez une image ou un Excel (.xlsx / .xls).`,
        );
        continue;
      }
      next.push({
        id: `file-${Date.now()}-${index}`,
        kind,
        uri: asset.uri,
        fileName: asset.name || undefined,
      });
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
      setError('Ajoutez au moins une image ou un fichier Excel.');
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
        rawText?: string;
        confidence: number;
        ocrSource: 'native' | 'fallback' | 'excel';
      }[] = [];

      const imageFiles = files.filter((file) => file.kind === 'image');
      const excelFiles = files.filter((file) => file.kind === 'excel');

      if (imageFiles.length > 0) {
        const ocrResults = await runOcrOnImages(
          imageFiles.map((file) => file.uri),
          proofType,
        );
        for (const result of ocrResults) {
          drafts.push({
            proofType,
            date: result.date,
            amountCents: result.amountCents,
            label: result.label,
            reference: result.reference,
            rawText: result.rawText,
            confidence: result.confidence,
            ocrSource: result.ocrSource,
          });
        }
      }

      for (const excel of excelFiles) {
        const buffer = await fetchArrayBuffer(excel.uri);
        const rows = parseExcelBuffer(buffer, proofType);
        if (rows.length === 0) {
          throw new Error(
            `Aucune ligne exploitable dans ${excel.fileName ?? 'le fichier Excel'}.`,
          );
        }
        for (const row of rows) {
          drafts.push({
            proofType,
            date: row.date,
            amountCents: row.amountCents,
            label: row.label,
            reference: row.reference,
            rawText: row.rawText,
            confidence: row.confidence,
            ocrSource: row.ocrSource,
          });
        }
      }

      if (drafts.length === 0) {
        throw new Error('Aucune ligne extraite.');
      }

      const sourceKind: ProofSourceKind =
        excelFiles.length > 0 && imageFiles.length === 0 ? 'excel' : 'image';
      const sourceFileNames = files
        .map((file) => file.fileName)
        .filter((name): name is string => Boolean(name));

      // Les URI / octets ne sont pas persistés — uniquement noms de fichiers.
      const { lineIds } = createBatchWithLines({
        proofType,
        drafts,
        sourceKind: excelFiles.length > 0 && imageFiles.length > 0
          ? undefined
          : sourceKind,
        sourceFileNames:
          sourceFileNames.length > 0 ? sourceFileNames : undefined,
        note:
          excelFiles.length > 0 && imageFiles.length > 0
            ? 'Import mixte image + Excel'
            : undefined,
      });

      const firstLineId = lineIds[0];
      if (firstLineId) {
        router.replace({
          pathname: '/preuves/valider',
          params: { lineId: firstLineId },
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

  return (
    <Screen
      title="Ajouter une preuve"
      subtitle="Choisissez le type, importez des images et/ou un Excel (.xlsx / .xls), puis lancez l’extraction."
    >
      {isWeb ? (
        <NoticeBanner
          tone="warning"
          title="Mode web — OCR démo pour les images"
          message="L’OCR natif n’est pas disponible dans le navigateur : les images utilisent un texte d’exemple. L’import Excel lit vraiment le classeur. Les fichiers sources ne sont pas conservés après extraction."
        />
      ) : (
        <NoticeBanner
          tone="info"
          title="Images et Excel"
          message="Même bouton Importer pour captures et tableurs. Après extraction, seules date / montant / intitulé sont gardés (pas d’image ni de texte brut durable)."
        />
      )}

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
                <View style={styles.excelBadge}>
                  <Text style={styles.excelBadgeText}>XLS</Text>
                </View>
              )}
              <View style={styles.fileMeta}>
                <Text style={styles.fileName} numberOfLines={2}>
                  {file.fileName ?? (file.kind === 'excel' ? 'Excel' : 'Image')}
                </Text>
                <Text style={styles.fileKind}>
                  {file.kind === 'excel' ? 'Tableur' : 'Image'} — aperçu local
                </Text>
              </View>
              <Pressable onPress={() => removeFile(file.id)} hitSlop={8}>
                <Text style={styles.remove}>Retirer</Text>
              </Pressable>
            </View>
          ))}
          <Text style={styles.hint}>
            {imageCount > 0 ? `${imageCount} image(s)` : null}
            {imageCount > 0 && excelCount > 0 ? ' · ' : null}
            {excelCount > 0 ? `${excelCount} Excel` : null}
            {' — non conservé(s) après extraction.'}
          </Text>
        </View>
      ) : (
        <Text style={styles.hint}>
          Aucun fichier pour l&apos;instant. Importez une image (OCR) ou un
          Excel avec colonnes date / montant / intitulé.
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
          label={
            excelCount > 0 && imageCount === 0
              ? 'Lire le Excel'
              : imageCount > 0 && excelCount === 0
                ? "Lancer l'OCR"
                : 'Extraire'
          }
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
  excelBadge: {
    width: 56,
    height: 56,
    borderRadius: 10,
    backgroundColor: colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  excelBadgeText: {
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
    color: colors.danger,
  },
  busy: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
});
