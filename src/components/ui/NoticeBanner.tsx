import { StyleSheet, Text, View } from 'react-native';
import { colors } from '@/theme/colors';

type NoticeBannerProps = {
  title: string;
  message: string;
  tone?: 'info' | 'warning' | 'mutuelle';
};

export function NoticeBanner({
  title,
  message,
  tone = 'info',
}: NoticeBannerProps) {
  const isWarning = tone === 'warning';
  const isMutuelle = tone === 'mutuelle';

  return (
    <View
      style={[
        styles.banner,
        isWarning ? styles.warning : isMutuelle ? styles.mutuelle : styles.info,
      ]}
    >
      <Text
        style={[
          styles.title,
          isWarning && styles.warningTitle,
          isMutuelle && styles.mutuelleTitle,
        ]}
      >
        {title}
      </Text>
      <Text style={styles.message}>{message}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    borderRadius: 14,
    padding: 14,
    gap: 4,
    borderWidth: 1,
  },
  info: {
    backgroundColor: colors.accentSoft,
    borderColor: colors.border,
  },
  warning: {
    backgroundColor: colors.warningSoft,
    borderColor: '#E8D7A0',
  },
  mutuelle: {
    backgroundColor: colors.iconMutuelleSoft,
    borderColor: '#C9BFF0',
  },
  title: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.accent,
  },
  warningTitle: {
    color: colors.warning,
  },
  mutuelleTitle: {
    color: colors.iconMutuelle,
  },
  message: {
    fontSize: 13,
    lineHeight: 19,
    color: colors.textMuted,
  },
});
