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
import { ActiveBeneficiaryPicker } from '@/components/beneficiaire/ActiveBeneficiaryPicker';
import { ExclusiveSwitch } from '@/components/ui/ExclusiveSwitch';
import { NAV_ICON_THEME, type NavIconName } from '@/components/ui/NavIcon';
import { NoticeBanner } from '@/components/ui/NoticeBanner';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { Screen } from '@/components/ui/Screen';
import {
  CARE_IMPORT_OPTIONS,
  careCategoryAppliesToProofType,
  careCategoryLabel,
  type CareImportCategory,
} from '@/domain/soin/careCategory';
import { detectImportKind } from '@/import/detectImport';
import { downloadMutuelleTemplate } from '@/import/downloadMutuelleTemplate';
import {
  useImportProofBatch,
  type PendingFile,
} from '@/hooks/useImportProofBatch';
import { colors } from '@/theme/colors';
import {
  PROOF_TYPE_LABELS,
  type ProofType,
} from '@/types/preuve';

/** Libellés courts + icônes / illumination identiques au menu. */
const PARCOURS_OPTIONS: {
  value: ProofType;
  label: string;
  icon: NavIconName;
  tint: string;
  soft: string;
}[] = [
  {
    value: 'paiement_soin',
    label: '1 · Dépenses',
    icon: 'soins',
    ...pickTheme('soins'),
  },
  {
    value: 'releve_cpam',
    label: '2 · CPAM',
    icon: 'remboursements',
    ...pickTheme('remboursements'),
  },
  {
    value: 'releve_mutuelle',
    label: '2 · Mutuelle',
    icon: 'mutuelle',
    ...pickTheme('mutuelle'),
  },
  {
    value: 'virement_banque',
    label: '3 · Virements',
    icon: 'banque',
    ...pickTheme('banque'),
  },
];

function pickTheme(name: NavIconName) {
  const theme = NAV_ICON_THEME[name];
  return { tint: theme.tint, soft: theme.soft };
}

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
      'Actes hors pharmacie (G, CS, C, etc.). Même réf CPAM = même opération. Filtrage aussi sur le bénéficiaire actif. Un export d’opérations bancaires est trié tout seul : paiements de soin seulement, sans filtre Consultation / Pharmacie.',
  },
  pharmacie: {
    title: 'Mode Pharmacie',
    message:
      'Codes PH*/HD*/HG*/HDR/FRT… et intitulés pharmacie. Même réf CPAM = même opération. Filtrage aussi sur le bénéficiaire actif. Un export d’opérations bancaires est trié tout seul : paiements de soin seulement, sans filtre Consultation / Pharmacie.',
  },
} as const;

function parseProofTypeParam(raw: string | string[] | undefined): ProofType {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (value && PARCOURS_OPTIONS.some((option) => option.value === value)) {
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
  const { busy, error, setError, notice, runImport } = useImportProofBatch();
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
  const isMutuelle = proofType === 'releve_mutuelle';
  const isVirement = proofType === 'virement_banque';
  const isCpam = proofType === 'releve_cpam';
  const showCareCategory = careCategoryAppliesToProofType(proofType);

  const extractLabel = isMutuelle
    ? files.length === 0
      ? 'Lire le modèle Excel'
      : 'Lire le Excel mutuelle'
    : files.length === 0
      ? 'Extraire'
      : imageCount > 0 && excelCount === 0 && pdfCount === 0
        ? "Lancer l'OCR"
        : excelCount > 0 && imageCount === 0 && pdfCount === 0
          ? 'Lire le Excel'
          : pdfCount > 0 && imageCount === 0 && excelCount === 0
            ? 'Lire le PDF'
            : 'Extraire';

  function handleDownloadMutuelleTemplate() {
    setError(null);
    try {
      downloadMutuelleTemplate();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Impossible de télécharger le modèle Excel.',
      );
    }
  }

  async function pickMutuelleExcel() {
    setError(null);
    const result = await DocumentPicker.getDocumentAsync({
      multiple: true,
      copyToCacheDirectory: true,
      type: [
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
      if (kind !== 'excel') {
        rejected.push(asset.name || 'fichier');
        continue;
      }
      next.push({
        id: `file-${Date.now()}-${index}`,
        kind: 'excel',
        uri: asset.uri,
        fileName: asset.name || undefined,
      });
    }
    if (rejected.length > 0) {
      setError(
        `Pour la mutuelle, seul le modèle Excel (.xlsx) est accepté : ${rejected.join(', ')}.`,
      );
    }
    if (next.length > 0) {
      appendFiles(next);
    }
  }

  return (
    <Screen
      title="Ajouter une preuve"
      subtitle={
        isMutuelle
          ? 'Remboursements annoncés · Mutuelle — téléchargez le modèle Excel, remplissez-le (Date des soins, Date du virement, Montant, Intitulé, Référence), puis importez le fichier.'
          : isVirement
            ? '3 · Virements reçus — importez un extrait ou un export d’opérations (images / PDF / Excel). Seuls les crédits CPAM et mutuelle sont gardés, puis une suggestion de rattachement est proposée.'
            : isCpam
              ? '2 · Remboursements annoncés CPAM — importez le relevé mensuel (image / Excel / PDF). Consultations, pharmacie et retenues du même versement sont conservées.'
              : `Choisir Consultation ou Pharmacie, puis l’étape du parcours (${PROOF_TYPE_LABELS[proofType]}) et importer (image / Excel / PDF).`
      }
    >
      <ActiveBeneficiaryPicker />
      {showCareCategory ? (
        <>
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
        </>
      ) : isCpam ? (
        <NoticeBanner
          tone="info"
          title="Relevé CPAM mensuel"
          message="Le relevé mélange consultations, pharmacie et retenues négatives d’un même versement. L’interrupteur Consultation / Pharmacie reste réservé aux tickets et photos de dépense."
        />
      ) : isVirement ? (
        <NoticeBanner
          tone="info"
          title="Extrait bancaire · crédits CPAM et mutuelle"
          message="Le parseur garde les crédits CPAM (« VIREMENT DE CPAM »…) et mutuelle (« … PRESTATIONS SANTE », remboursements frais de santé). Cotisations, virements perso, remises de chèques et lignes exclues sont ignorés. Date, montant et intitulé seulement."
        />
      ) : (
        <NoticeBanner
          tone="mutuelle"
          title="Import mutuelle via modèle Excel"
          message="Téléchargez le modèle SRS, conservez les en-têtes Date des soins · Date du virement · Montant · Intitulé · Référence, remplacez les lignes d’exemple par vos remboursements, puis importez le .xlsx. Un ancien fichier Date · Montant · Intitulé · Référence reste lisible. Images et PDF ne sont pas acceptés pour la mutuelle."
        />
      )}

      <ExclusiveSwitch
        label="Étape du parcours"
        options={PARCOURS_OPTIONS}
        value={proofType}
        onChange={(next) => {
          setProofType(next);
          setError(null);
          if (next === 'releve_mutuelle') {
            setFiles((prev) => prev.filter((file) => file.kind === 'excel'));
          }
        }}
      />
      <Text style={styles.parcoursHint}>{PROOF_TYPE_LABELS[proofType]}</Text>

      {isMutuelle ? (
        <PrimaryButton
          label="Télécharger le modèle"
          variant="secondary"
          onPress={handleDownloadMutuelleTemplate}
        />
      ) : null}

      <View style={styles.actionsRow}>
        <View style={styles.actionFlex}>
          <PrimaryButton
            label={isMutuelle ? 'Importer le fichier Excel' : 'Importer'}
            variant="secondary"
            onPress={() => {
              void (isMutuelle ? pickMutuelleExcel() : pickImportFiles());
            }}
          />
        </View>
        {!isWeb && !isMutuelle ? (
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
          {isMutuelle
            ? 'Aucun fichier pour l’instant. Téléchargez le modèle, remplissez Date des soins · Date du virement · Montant · Intitulé · Référence, puis importez le .xlsx.'
            : isVirement
              ? 'Aucun fichier pour l’instant. Importez une ou plusieurs images, Excel ou PDF d’extrait bancaire — même bouton, envoi multiple.'
              : isCpam
                ? 'Aucun fichier pour l’instant. Importez le relevé CPAM (image, Excel ou PDF) — consultations, pharmacie et retenues du lot sont extraites ensemble.'
                : `Aucun fichier pour l'instant. Importez une ou plusieurs images (OCR), Excel ou PDF textuels — colonnes / texte date · montant · intitulé. Mode actuel : ${careCategoryLabel(careCategory)}.`}
        </Text>
      )}

      {error ? <Text style={styles.error}>{error}</Text> : null}
      {notice ? (
        <NoticeBanner tone="info" title="Relevé importé" message={notice} />
      ) : null}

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
  parcoursHint: {
    marginTop: -4,
    fontSize: 12,
    lineHeight: 17,
    color: colors.textMuted,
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
