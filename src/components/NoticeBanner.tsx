import { StyleSheet, Text, View } from 'react-native';
import { colors } from '@/theme/colors';

type NoticeBannerProps = {
  title: string;
  message: string;
  tone?: 'info' | 'warning';
};

export function NoticeBanner({
  title,
  message,
  tone = 'info',
}: NoticeBannerProps) {
  const isWarning = tone === 'warning';

  return (
    <View
      style={[
        styles.banner,
        isWarning ? styles.warning : styles.info,
      ]}
    >
      <Text style={[styles.title, isWarning && styles.warningTitle]}>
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
  title: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.accent,
  },
  warningTitle: {
    color: colors.warning,
  },
  message: {
    fontSize: 13,
    lineHeight: 19,
    color: colors.textMuted,
  },
});
