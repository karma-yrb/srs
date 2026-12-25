import { Link } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors } from '@/theme/colors';
import { APP_VERSION } from '@/version';

type BrandWithVersionProps = {
  /** Variante visuelle selon l’emplacement. */
  variant?: 'side' | 'header';
};

export function BrandWithVersion({
  variant = 'header',
}: BrandWithVersionProps) {
  const brandStyle =
    variant === 'side' ? styles.sideBrand : styles.headerBrand;
  const versionStyle =
    variant === 'side' ? styles.sideVersion : styles.headerVersion;

  return (
    <View style={styles.row}>
      <Text style={brandStyle}>SRS</Text>
      <Link href="/notes" asChild>
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={`Notes de version ${APP_VERSION}`}
          hitSlop={8}
        >
          <Text style={versionStyle}>v{APP_VERSION}</Text>
        </Pressable>
      </Link>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 8,
    flexWrap: 'wrap',
  },
  sideBrand: {
    fontSize: 22,
    fontWeight: '800',
    color: colors.accent,
  },
  sideVersion: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.accent,
    opacity: 0.75,
    textDecorationLine: 'underline',
  },
  headerBrand: {
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    color: colors.accent,
  },
  headerVersion: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.accent,
    opacity: 0.8,
    textDecorationLine: 'underline',
  },
});
