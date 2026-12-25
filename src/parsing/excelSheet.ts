import * as XLSX from 'xlsx';
import { normalizeSearchText } from '@/utils/text';

/** En-tête Excel compact : casse, accents et ponctuation retirés. */
export function normalizeExcelHeader(value: unknown): string {
  return normalizeSearchText(String(value ?? ''), 'compact');
}

/**
 * Cellule Excel générique (modèle mutuelle et parseur libre) :
 * date → AAAA-MM-JJ, série Excel 30000–60000 → date, sinon texte.
 */
export function excelGenericCellToString(value: unknown): string {
  if (value == null) {
    return '';
  }
  if (value instanceof Date) {
    const y = value.getFullYear();
    const m = String(value.getMonth() + 1).padStart(2, '0');
    const d = String(value.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    // Dates Excel sérialisées (nombre de jours depuis 1899-12-30).
    if (value > 30000 && value < 60000) {
      const parsed = XLSX.SSF.parse_date_code(value);
      if (parsed) {
        return `${parsed.y}-${String(parsed.m).padStart(2, '0')}-${String(parsed.d).padStart(2, '0')}`;
      }
    }
    // Montant éventuel
    if (Number.isInteger(value)) {
      return String(value);
    }
    return value.toFixed(2).replace('.', ',');
  }
  return String(value).trim();
}
