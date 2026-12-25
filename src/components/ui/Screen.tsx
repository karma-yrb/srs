import { ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BrandWithVersion } from '@/components/ui/BrandWithVersion';
import { useLayoutMode } from '@/hooks/useLayoutMode';
import { colors } from '@/theme/colors';
import { pastelBackgroundStyle } from '@/theme/pastelBackground';

type ScreenProps = {
  title: string;
  subtitle?: string;
  children: ReactNode;
  /** Affiche « SRS » + version cliquable (défaut : oui). */
  showBrand?: boolean;
};

export function Screen({
  title,
  subtitle,
  children,
  showBrand = true,
}: ScreenProps) {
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
          {showBrand ? (
            <View style={styles.brandRow}>
              <BrandWithVersion variant="header" />
            </View>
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
    ...pastelBackgroundStyle,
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
  brandRow: {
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
