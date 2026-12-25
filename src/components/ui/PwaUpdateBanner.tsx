import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePwaUpdate } from '@/hooks/usePwaUpdate';
import { useConfirm } from '@/state/ConfirmDialog';
import { colors } from '@/theme/colors';
import { APP_VERSION } from '@/version';

/**
 * Bandeau interne : nouvelle version détectée, rechargement proposé.
 * Confirmation via modal interne, jamais de fenêtre système.
 */
export function PwaUpdateBanner() {
  const insets = useSafeAreaInsets();
  const confirm = useConfirm();
  const { availableVersion, dismiss, reload } = usePwaUpdate();

  if (!availableVersion) {
    return null;
  }

  const versionLabel =
    availableVersion !== APP_VERSION ? `v${availableVersion}` : 'à jour';

  const onReload = async () => {
    const accepted = await confirm({
      title: 'Recharger l’application ?',
      message:
        'La nouvelle version sera chargée. Vous reviendrez sur cette même page.',
      confirmLabel: 'Recharger',
      cancelLabel: 'Plus tard',
      tone: 'primary',
    });
    if (accepted) {
      await reload();
    }
  };

  return (
    <View
      pointerEvents="box-none"
      style={[styles.wrap, { paddingTop: Math.max(insets.top, 8) }]}
    >
      <View style={styles.banner} accessibilityRole="summary">
        <View style={styles.copy}>
          <Text style={styles.title}>Nouvelle version disponible</Text>
          <Text style={styles.message}>
            {availableVersion !== APP_VERSION
              ? `La version ${versionLabel} est prête. Rechargez pour l’utiliser, vous resterez sur cette page.`
              : 'Une mise à jour est prête. Rechargez pour l’utiliser, vous resterez sur cette page.'}
          </Text>
        </View>
        <View style={styles.actions}>
          <Pressable
            accessibilityRole="button"
            onPress={dismiss}
            style={({ pressed }) => [styles.later, pressed && styles.pressed]}
          >
            <Text style={styles.laterLabel}>Plus tard</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              void onReload();
            }}
            style={({ pressed }) => [styles.reload, pressed && styles.pressed]}
          >
            <Text style={styles.reloadLabel}>Recharger</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 40,
    paddingHorizontal: 12,
    paddingBottom: 8,
  },
  banner: {
    backgroundColor: colors.surface,
    borderColor: colors.accent,
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
    gap: 10,
    shadowColor: '#1E2A28',
    shadowOpacity: 0.12,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
  },
  copy: {
    gap: 4,
  },
  title: {
    fontSize: 15,
    fontWeight: '800',
    color: colors.accent,
  },
  message: {
    fontSize: 13,
    lineHeight: 19,
    color: colors.text,
  },
  actions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
  },
  later: {
    borderRadius: 10,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  laterLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.text,
  },
  reload: {
    borderRadius: 10,
    paddingVertical: 8,
    paddingHorizontal: 12,
    backgroundColor: colors.accent,
  },
  reloadLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  pressed: {
    opacity: 0.85,
  },
});
