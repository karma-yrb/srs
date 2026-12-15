export type ImportKind = 'image' | 'excel' | 'unknown';

const EXCEL_EXTENSIONS = ['.xlsx', '.xls'];
const IMAGE_EXTENSIONS = [
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
  '.heic',
  '.bmp',
];

const EXCEL_MIME = [
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-excel',
  'application/excel',
  'application/x-excel',
];

function extensionOf(nameOrUri: string): string {
  const clean = nameOrUri.split('?')[0]?.split('#')[0] ?? nameOrUri;
  const base = clean.split('/').pop() ?? clean;
  const dot = base.lastIndexOf('.');
  if (dot < 0) {
    return '';
  }
  return base.slice(dot).toLowerCase();
}

/**
 * Détecte image vs Excel à partir du nom de fichier et/ou du MIME.
 */
export function detectImportKind(input: {
  fileName?: string | null;
  mimeType?: string | null;
  uri?: string | null;
}): ImportKind {
  const mime = (input.mimeType ?? '').toLowerCase();
  if (mime.startsWith('image/')) {
    return 'image';
  }
  if (EXCEL_MIME.includes(mime) || mime.includes('spreadsheet')) {
    return 'excel';
  }

  const ext = extensionOf(input.fileName || input.uri || '');
  if (IMAGE_EXTENSIONS.includes(ext)) {
    return 'image';
  }
  if (EXCEL_EXTENSIONS.includes(ext)) {
    return 'excel';
  }
  return 'unknown';
}

export function isExcelFileName(fileName: string): boolean {
  return EXCEL_EXTENSIONS.includes(extensionOf(fileName));
}
