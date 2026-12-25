import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { Screen } from '@/components/ui/Screen';
import { colors } from '@/theme/colors';
import { formatDisplayDate } from '@/utils/date';
import {
  APP_VERSION,
  loadReleaseNotes,
  RELEASE_NOTES_PAGE_SIZE,
  type ReleaseNote,
} from '@/version';

export default function NotesDeVersionScreen() {
  const [page, setPage] = useState(0);
  const [notes, setNotes] = useState<ReleaseNote[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    void loadReleaseNotes().then((loaded) => {
      if (!cancelled) {
        setNotes(loaded);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const releaseNotes = notes ?? [];
  const totalPages = Math.max(
    1,
    Math.ceil(releaseNotes.length / RELEASE_NOTES_PAGE_SIZE),
  );
  const safePage = Math.min(page, totalPages - 1);

  const pageNotes = useMemo(() => {
    const start = safePage * RELEASE_NOTES_PAGE_SIZE;
    return releaseNotes.slice(start, start + RELEASE_NOTES_PAGE_SIZE);
  }, [releaseNotes, safePage]);

  const rangeStart =
    releaseNotes.length === 0
      ? 0
      : safePage * RELEASE_NOTES_PAGE_SIZE + 1;
  const rangeEnd = Math.min(
    (safePage + 1) * RELEASE_NOTES_PAGE_SIZE,
    releaseNotes.length,
  );

  return (
    <Screen
      title="Notes de version"
      subtitle={
        notes
          ? `SRS v${APP_VERSION} — historique complet (${notes.length} versions).`
          : `SRS v${APP_VERSION} — chargement de l’historique…`
      }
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

      <Text style={styles.pagerMeta}>
        {notes
          ? `${rangeStart}–${rangeEnd} / ${releaseNotes.length} · page ${safePage + 1} / ${totalPages}`
          : 'Chargement…'}
      </Text>

      {pageNotes.map((release) => (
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

      {totalPages > 1 ? (
        <View style={styles.pagerActions}>
          <View style={styles.pagerButton}>
            <PrimaryButton
              label="Précédent"
              variant="secondary"
              disabled={safePage <= 0}
              onPress={() => setPage((current) => Math.max(0, current - 1))}
            />
          </View>
          <View style={styles.pagerButton}>
            <PrimaryButton
              label="Suivant"
              variant="secondary"
              disabled={safePage >= totalPages - 1}
              onPress={() =>
                setPage((current) => Math.min(totalPages - 1, current + 1))
              }
            />
          </View>
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  pagerMeta: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textMuted,
  },
  pagerActions: {
    flexDirection: 'row',
    gap: 10,
  },
  pagerButton: {
    flex: 1,
  },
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
