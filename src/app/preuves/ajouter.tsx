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
import { runOcrOnImages } from '@/ocr/runOcr';
import { useProofStore } from '@/state/ProofStore';
import { colors } from '@/theme/colors';
import {
  PROOF_TYPE_LABELS,
  PROOF_TYPES,
  type ProofImage,
  type ProofType,
} from '@/types/preuve';

const isWeb = Platform.OS === 'web';

export default function AjouterPreuveScreen() {
  const { createBatchWithLines } = useProofStore();
  const [proofType, setProofType] = useState<ProofType>('releve_cpam');
  const [images, setImages] = useState<ProofImage[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function pickImages(source: 'library' | 'camera') {
    setError(null);

    if (isWeb && source === 'camera') {
      setError(
        'Sur le navigateur, utilisez Galerie / fichier. La caméra web n’est pas fiable pour ce MVP.',
      );
      return;
    }

    const options: ImagePicker.ImagePickerOptions = {
      mediaTypes: ['images'],
      quality: 1,
      allowsMultipleSelection: source === 'library',
    };

    if (source === 'camera') {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) {
        setError("Permission caméra refusée.");
        return;
      }
    } else if (!isWeb) {
      const permission =
        await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        setError('Permission photos refusée.');
        return;
      }
    }

    const result =
      source === 'camera'
        ? await ImagePicker.launchCameraAsync(options)
        : await ImagePicker.launchImageLibraryAsync(options);

    if (result.canceled) {
      return;
    }

    const next = result.assets.map((asset, index) => ({
      id: `img-${Date.now()}-${index}`,
      uri: asset.uri,
      fileName: asset.fileName ?? undefined,
    }));
    setImages((prev) => [...prev, ...next]);
  }

  async function launchOcr() {
    if (images.length === 0) {
      setError('Ajoutez au moins une capture.');
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const ocrResults = await runOcrOnImages(
        images.map((image) => image.uri),
        proofType,
      );
      const { lineIds } = createBatchWithLines({
        proofType,
        images,
        drafts: ocrResults.map((result) => ({
          proofType,
          date: result.date,
          amountCents: result.amountCents,
          label: result.label,
          beneficiary: result.beneficiary,
          reference: result.reference,
          rawText: result.rawText,
          confidence: result.confidence,
          ocrSource: result.ocrSource,
        })),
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
          : "Échec de l'OCR. Réessayez ou corrigez manuellement.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen
      title="Ajouter une preuve"
      subtitle="Choisissez le type, joignez une ou plusieurs captures, puis lancez l'OCR."
    >
      {isWeb ? (
        <NoticeBanner
          tone="warning"
          title="Mode web — OCR démo"
          message="L’OCR natif (ML Kit / Vision) n’est pas disponible dans le navigateur. Après sélection d’une image, le flux utilise un texte d’exemple + parsing heuristique pour valider l’UI. OCR réel = development build iOS/Android."
        />
      ) : null}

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
            label={isWeb ? 'Fichier / galerie' : 'Galerie'}
            variant="secondary"
            onPress={() => {
              void pickImages('library');
            }}
          />
        </View>
        {!isWeb ? (
          <View style={styles.actionFlex}>
            <PrimaryButton
              label="Caméra"
              variant="secondary"
              onPress={() => {
                void pickImages('camera');
              }}
            />
          </View>
        ) : null}
      </View>

      {images.length > 0 ? (
        <View style={styles.previewRow}>
          {images.map((image) => (
            <Image
              key={image.id}
              source={{ uri: image.uri }}
              style={styles.preview}
            />
          ))}
        </View>
      ) : (
        <Text style={styles.hint}>
          Aucune capture pour l&apos;instant.
          {isWeb
            ? ' Choisissez un fichier image pour enchaîner le flux (OCR démo).'
            : ' Sur Expo Go sans development build, l’OCR bascule en mode démo.'}
        </Text>
      )}

      {error ? <Text style={styles.error}>{error}</Text> : null}

      {busy ? (
        <View style={styles.busy}>
          <ActivityIndicator color={colors.accent} />
          <Text style={styles.hint}>OCR en cours…</Text>
        </View>
      ) : (
        <PrimaryButton
          label="Lancer l'OCR"
          onPress={() => {
            void launchOcr();
          }}
          disabled={images.length === 0}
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
  previewRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  preview: {
    width: 88,
    height: 88,
    borderRadius: 12,
    backgroundColor: colors.border,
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
