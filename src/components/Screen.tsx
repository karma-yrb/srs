import { ReactNode } from 'react';
import { Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLayoutMode } from '@/hooks/useLayoutMode';
import { colors } from '@/theme/colors';

type ScreenProps = {
  title: string;
  subtitle?: string;
  children: ReactNode;
};

export function Screen({ title, subtitle, children }: ScreenProps) {
  const { contentMaxWidth, isWide } = useLayoutMode();

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          isWide && styles.contentWide,
          contentMaxWidth != null && { maxWidth: contentMaxWidth },
        ]}
        style={styles.scroll}
      >
        <View style={styles.header}>
          {Platform.OS === 'web' && isWide ? (
            <Text style={styles.brand}>SRS</Text>
          ) : null}
          <Text style={styles.title}>{title}</Text>
          {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
        </View>
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.background,
  },
  scroll: {
    flex: 1,
    width: '100%',
  },
  content: {
    paddingHorizontal: 20,
    paddingBottom: 32,
    gap: 14,
    width: '100%',
    alignSelf: 'center',
  },
  contentWide: {
    paddingHorizontal: 32,
    paddingTop: 8,
  },
  header: {
    gap: 6,
    paddingTop: 8,
    paddingBottom: 4,
  },
  brand: {
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    color: colors.accent,
    marginBottom: 2,
  },
  title: {
    fontSize: 28,
    fontWeight: '700',
    color: colors.text,
  },
  subtitle: {
    fontSize: 15,
    lineHeight: 22,
    color: colors.textMuted,
  },
});
