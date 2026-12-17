import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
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
import { ExclusiveSwitch } from '@/components/ExclusiveSwitch';
import { NoticeBanner } from '@/components/NoticeBanner';
import { PrimaryButton } from '@/components/PrimaryButton';
import { Screen } from '@/components/Screen';
import {
  CARE_IMPORT_OPTIONS,
  careCategoryLabel,
  type CareImportCategory,
} from '@/domain/careCategory';
import { detectImportKind } from '@/import/detectImport';
import {
  useImportProofBatch,
  type PendingFile,
} from '@/hooks/useImportProofBatch';
import { colors } from '@/theme/colors';
import {
  PROOF_TYPE_LABELS,
  PROOF_TYPES,
  type ProofType,
} from '@/types/preuve';

const isWeb = Platform.OS === 'web';

const KIND_LABEL = {
  image: 'Image',
  excel: 'Tableur',
  pdf: 'PDF',
} as const;

const KIND_BADGE = {
  excel: 'XLS',
  pdf: 'PDF',
} as const;

const CARE_HELP = {
  consultation: {
    title: 'Mode Consultation',
    message:
      'Actes hors pharmacie (G, CS, C, etc.). Même réf CPAM = même opération. Filtrage aussi sur le bénéficiaire actif.',
  },
  pharmacie: {
    title: 'Mode Pharmacie',
    message:
      'Codes PH*/HD*/HG*/HDR/FRT… et intitulés pharmacie. Même réf CPAM = même opération. Filtrage aussi sur le bénéficiaire actif.',
  },
} as const;

function parseProofTypeParam(raw: string | string[] | undefined): ProofType {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (value && (PROOF_TYPES as string[]).includes(value)) {
    return value as ProofType;
  }
  return 'releve_cpam';
}

export default function AjouterPreuveScreen() {
  const { proofType: proofTypeParam } = useLocalSearchParams<{
    proofType?: string;
  }>();
  const routeProofType = useMemo(
    () => parseProofTypeParam(proofTypeParam),
    [proofTypeParam],
  );
  const { busy, error, setError, runImport } = useImportProofBatch();
  const [proofType, setProofType] = useState<ProofType>(routeProofType);
  const [syncedRouteType, setSyncedRouteType] =
    useState<ProofType>(routeProofType);
  const [careCategory, setCareCategory] =
    useState<CareImportCategory>('consultation');
  const [files, setFiles] = useState<PendingFile[]>([]);
  const careHelp = CARE_HELP[careCategory];

  if (routeProofType !== syncedRouteType) {
    setSyncedRouteType(routeProofType);
    setProofType(routeProofType);
  }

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
      subtitle={`Choisir Consultation ou Pharmacie, puis l’étape du parcours (${PROOF_TYPE_LABELS[proofType]}) et importer (image / Excel / PDF).`}
    >
      <ActiveBeneficiaryPicker />
      <ExclusiveSwitch
        label="Consultation ou Pharmacie"
        options={CARE_IMPORT_OPTIONS}
        value={careCategory}
        onChange={setCareCategory}
      />
      <NoticeBanner
        tone="info"
        title={careHelp.title}
        message={careHelp.message}
      />

      <Text style={styles.section}>Étape du parcours</Text>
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
          intitulé. Mode actuel : {careCategoryLabel(careCategory)}.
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
            void runImport({ files, proofType, careCategory });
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
