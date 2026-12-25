import { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { FieldEditor } from '@/components/ui/FieldEditor';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { useAuth } from '@/state/AuthStore';
import { useProofStore } from '@/state/ProofStore';
import { colors } from '@/theme/colors';

function syncLabel(
  status: ReturnType<typeof useProofStore>['syncStatus'],
): string {
  switch (status) {
    case 'local_only':
      return 'Local uniquement (cloud non configuré)';
    case 'hydrating':
      return 'Chargement du snapshot cloud…';
    case 'saving':
      return 'Envoi du snapshot…';
    case 'conflict':
      return 'Conflit — snapshot remote rechargé';
    case 'error':
      return 'Erreur de sync';
    default:
      return 'Prêt';
  }
}

export function SyncAccountPanel() {
  const {
    configured,
    status,
    user,
    error,
    sendOtpCode,
    verifyOtpCode,
    signOut,
    clearError,
  } = useAuth();
  const { syncStatus, syncError, pushSnapshotNow } = useProofStore();

  const [email, setEmail] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [loading, setLoading] = useState(false);

  const helper = useMemo(() => {
    if (!configured) {
      return (
        'Définir EXPO_PUBLIC_SUPABASE_URL et EXPO_PUBLIC_SUPABASE_ANON_KEY ' +
        'pour activer la sync multi-appareils (voir docs/supabase-setup.md).'
      );
    }
    if (status === 'authenticated') {
      if (syncStatus === 'conflict') {
        return (
          'Conflit détecté : un autre appareil avait une version plus récente. ' +
          'Les données remote ont été rechargées. Rouvrez l’app sur l’autre appareil si besoin.'
        );
      }
      return 'Connecté : le ProofStore est synchronisé (snapshot last-write-wins).';
    }
    if (step === 'code') {
      return 'Saisissez le code à 6–10 chiffres reçu par e-mail (ou ouvrez le magic link).';
    }
    return 'Recevez un lien / code par e-mail pour synchroniser vos données entre appareils.';
  }, [configured, status, step, syncStatus]);

  async function onSendCode() {
    setLoading(true);
    clearError();
    try {
      const ok = await sendOtpCode(email);
      if (ok) {
        setStep('code');
      }
    } finally {
      setLoading(false);
    }
  }

  async function onVerifyCode() {
    setLoading(true);
    clearError();
    try {
      await verifyOtpCode(email, otpCode);
    } finally {
      setLoading(false);
    }
  }

  return (
    <View style={styles.panel}>
      <Text style={styles.title}>Sync multi-appareils</Text>
      <Text style={styles.helper}>{helper}</Text>
      <Text style={styles.meta}>État : {syncLabel(syncStatus)}</Text>
      {user?.email ? (
        <Text style={styles.meta}>Compte : {user.email}</Text>
      ) : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {syncError ? (
        <Text
          style={
            syncStatus === 'conflict' ? styles.conflict : styles.error
          }
        >
          {syncError}
        </Text>
      ) : null}

      {!configured ? null : status === 'authenticated' ? (
        <View style={styles.actions}>
          <PrimaryButton
            label={loading ? '…' : 'Synchroniser maintenant'}
            onPress={() => {
              setLoading(true);
              void pushSnapshotNow().finally(() => setLoading(false));
            }}
            disabled={loading}
          />
          <PrimaryButton
            label="Se déconnecter"
            variant="secondary"
            onPress={() => {
              setLoading(true);
              void signOut().finally(() => setLoading(false));
            }}
            disabled={loading}
          />
        </View>
      ) : status === 'loading' ? (
        <Text style={styles.meta}>Vérification de la session…</Text>
      ) : step === 'email' ? (
        <View style={styles.actions}>
          <FieldEditor
            label="E-mail"
            value={email}
            onChangeText={setEmail}
            placeholder="prenom.nom@email.com"
            autoCapitalize="none"
            keyboardType="email-address"
          />
          <PrimaryButton
            label={loading ? 'Envoi…' : 'Envoyer le code / lien'}
            onPress={() => void onSendCode()}
            disabled={loading || !email.trim()}
          />
        </View>
      ) : (
        <View style={styles.actions}>
          <FieldEditor
            label="E-mail"
            value={email}
            onChangeText={setEmail}
            editable={false}
          />
          <FieldEditor
            label="Code (6 à 10 chiffres)"
            value={otpCode}
            onChangeText={(text) =>
              setOtpCode(text.replace(/\D+/g, '').slice(0, 10))
            }
            placeholder="123456"
            keyboardType="number-pad"
          />
          <PrimaryButton
            label={loading ? 'Vérification…' : 'Valider le code'}
            onPress={() => void onVerifyCode()}
            disabled={loading || otpCode.length < 6}
          />
          <PrimaryButton
            label="Changer d’e-mail"
            variant="secondary"
            onPress={() => {
              setStep('email');
              setOtpCode('');
              clearError();
            }}
            disabled={loading}
          />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    gap: 10,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    padding: 14,
  },
  title: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.text,
  },
  helper: {
    fontSize: 13,
    color: colors.textMuted,
    lineHeight: 18,
  },
  meta: {
    fontSize: 12,
    color: colors.textMuted,
  },
  error: {
    fontSize: 13,
    color: colors.danger,
  },
  conflict: {
    fontSize: 13,
    color: colors.warning,
    backgroundColor: colors.warningSoft,
    borderRadius: 8,
    padding: 8,
    overflow: 'hidden',
  },
  actions: {
    gap: 10,
  },
});
