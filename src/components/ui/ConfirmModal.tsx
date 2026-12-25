import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { colors } from '@/theme/colors';

export type ConfirmTone = 'danger' | 'primary' | 'edit';

type ConfirmModalProps = {
  visible: boolean;
  title: string;
  message: string;
  items?: string[];
  moreLabel?: string;
  confirmLabel: string;
  cancelLabel: string;
  tone: ConfirmTone;
  onConfirm: () => void;
  onCancel: () => void;
};

/**
 * Modal de confirmation interne (jamais window.confirm / Alert système).
 */
export function ConfirmModal({
  visible,
  title,
  message,
  items,
  moreLabel,
  confirmLabel,
  cancelLabel,
  tone,
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  const hasList = (items?.length ?? 0) > 0 || Boolean(moreLabel);
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onCancel}
      statusBarTranslucent
    >
      <View style={styles.backdrop}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Fermer la confirmation"
          style={StyleSheet.absoluteFill}
          onPress={onCancel}
        />
        <View style={styles.card} accessibilityRole="summary">
          <Text style={styles.title}>{title}</Text>
          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.scrollContent}
            bounces={false}
          >
            <Text style={styles.message}>{message}</Text>
            {hasList ? (
              <View style={styles.list}>
                {items?.map((item, index) => (
                  <Text key={`${index}-${item}`} style={styles.item}>
                    {item}
                  </Text>
                ))}
                {moreLabel ? (
                  <Text style={styles.more}>{moreLabel}</Text>
                ) : null}
              </View>
            ) : null}
          </ScrollView>
          <View style={styles.actions}>
            <Pressable
              accessibilityRole="button"
              onPress={onCancel}
              style={({ pressed }) => [
                styles.button,
                styles.cancelButton,
                pressed && styles.pressed,
              ]}
            >
              <Text style={styles.cancelLabel}>{cancelLabel}</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={onConfirm}
              style={({ pressed }) => [
                styles.button,
                tone === 'danger' && styles.dangerButton,
                tone === 'primary' && styles.primaryButton,
                tone === 'edit' && styles.editButton,
                pressed && styles.pressed,
              ]}
            >
              <Text
                style={[
                  styles.confirmLabel,
                  tone === 'danger' && styles.dangerLabel,
                  tone === 'edit' && styles.editLabel,
                ]}
              >
                {confirmLabel}
              </Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(27, 43, 40, 0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  card: {
    width: '100%',
    maxWidth: 420,
    maxHeight: '86%',
    backgroundColor: colors.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 20,
    gap: 12,
  },
  scroll: {
    flexGrow: 0,
  },
  scrollContent: {
    gap: 12,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.text,
  },
  message: {
    fontSize: 15,
    lineHeight: 22,
    color: colors.textMuted,
  },
  list: {
    gap: 8,
  },
  item: {
    fontSize: 14,
    lineHeight: 20,
    color: colors.text,
  },
  more: {
    fontSize: 14,
    lineHeight: 20,
    color: colors.textMuted,
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 8,
  },
  button: {
    flex: 1,
    borderRadius: 12,
    paddingVertical: 13,
    paddingHorizontal: 12,
    alignItems: 'center',
  },
  cancelButton: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  primaryButton: {
    backgroundColor: colors.accent,
  },
  dangerButton: {
    backgroundColor: colors.dangerSoft,
    borderWidth: 1,
    borderColor: colors.dangerBorder,
  },
  editButton: {
    backgroundColor: colors.editSoft,
    borderWidth: 1,
    borderColor: colors.editBorder,
  },
  pressed: {
    opacity: 0.85,
  },
  cancelLabel: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.text,
  },
  confirmLabel: {
    fontSize: 15,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  dangerLabel: {
    color: colors.danger,
  },
  editLabel: {
    color: colors.edit,
  },
});
