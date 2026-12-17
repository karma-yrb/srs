/**
 * Téléchargement web / PWA du modèle Excel mutuelle.
 * Isolé de `mutuelleExcel.ts` pour ne pas tirer `react-native` dans les tests Node.
 */

import { Platform } from 'react-native';
import {
  MUTUELLE_TEMPLATE_FILENAME,
  buildMutuelleTemplateBuffer,
} from '@/import/mutuelleExcel';

export function downloadMutuelleTemplate(): void {
  if (Platform.OS !== 'web' || typeof document === 'undefined') {
    throw new Error(
      'Le téléchargement du modèle Excel est disponible sur la version web / PWA.',
    );
  }
  const buffer = buildMutuelleTemplateBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = MUTUELLE_TEMPLATE_FILENAME;
  anchor.rel = 'noopener';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}
