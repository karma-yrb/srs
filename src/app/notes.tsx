import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { PrimaryButton } from '@/components/PrimaryButton';
import { Screen } from '@/components/Screen';
import { colors } from '@/theme/colors';
import { formatDisplayDate } from '@/utils/date';
import { APP_VERSION, RELEASE_NOTES } from '@/version';

export default function NotesDeVersionScreen() {
  return (
    <Screen
      title="Notes de version"
      subtitle={`SRS v${APP_VERSION} — historique des livraisons visibles.`}
      showBrand={false}
    >
      <PrimaryButton
        label="Retour"
        variant="secondary"
        onPress={() => {
          if (router.canGoBack()) {
            router.back();
          } else {
            router.replace('/');
          }
        }}
      />

      {RELEASE_NOTES.map((release) => (
        <View key={release.version} style={styles.release}>
          <View style={styles.releaseHeader}>
            <Text style={styles.versionLabel}>v{release.version}</Text>
            <Text style={styles.dateLabel}>
              {formatDisplayDate(release.date)}
            </Text>
          </View>
          <Text style={styles.summary}>{release.summary}</Text>
          {release.sections.map((section) => (
            <View key={section.heading} style={styles.section}>
              <Text style={styles.sectionHeading}>{section.heading}</Text>
              {section.items.map((item) => (
                <Text key={item} style={styles.item}>
                  • {item}
                </Text>
              ))}
            </View>
          ))}
        </View>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  release: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 16,
    padding: 16,
    gap: 12,
  },
  releaseHeader: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: 12,
    flexWrap: 'wrap',
  },
  versionLabel: {
    fontSize: 20,
    fontWeight: '800',
    color: colors.accent,
  },
  dateLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textMuted,
  },
  summary: {
    fontSize: 15,
    lineHeight: 22,
    color: colors.text,
  },
  section: {
    gap: 6,
  },
  sectionHeading: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.text,
    marginTop: 4,
  },
  item: {
    fontSize: 14,
    lineHeight: 21,
    color: colors.textMuted,
    paddingLeft: 2,
  },
});
