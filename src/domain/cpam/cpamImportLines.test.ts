import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { fallbackDemoText } from '@/parsing/parsePlainText';
import { parseCpamReleveForImport } from '@/ocr/parseCpamReleve';
import {
  buildImportedExtractedLines,
  firstPendingImportedLineId,
} from '@/domain/cpam/cpamImportLines';
import { lineIdsInBatch } from '@/domain/preuves/validationQueue';
import type { ExtractedLine } from '@/types/preuve';

function sequentialIds() {
  let n = 0;
  return (prefix: string) => `${prefix}-${++n}`;
}

describe('buildImportedExtractedLines', () => {
  it('enregistre la FRT de démo sans la laisser à valider', () => {
    const text = fallbackDemoText('releve_cpam').join('\n');
    const imported = parseCpamReleveForImport(text);
    const lines = buildImportedExtractedLines({
      batchId: 'batch-demo',
      drafts: imported.rows.map((row) => ({
        proofType: 'releve_cpam' as const,
        date: row.date,
        amountCents: row.amountCents,
        label: row.label,
        reference: row.reference,
        natureCode: row.natureCode,
        beneficiaryId: 'ben-1',
        rawText: row.rawText,
        confidence: row.confidence,
        ocrSource: 'fallback' as const,
        paidCents: row.paidCents,
        baseCents: row.baseCents,
        ratePercent: row.ratePercent,
        section: row.section,
        role: row.role,
        paymentDate: row.paymentDate,
        paymentTotalCents: row.paymentTotalCents,
      })),
      createId: sequentialIds(),
    });

    const franchise = lines.find(
      (line) =>
        line.natureCode === 'FRT' &&
        line.reference === '0010-2536410005252' &&
        line.amountCents === -100,
    );
    assert.ok(franchise);
    assert.equal(franchise?.validationStatus, 'classee');
    assert.equal(franchise?.role, 'retenue_constatee');
    assert.equal(franchise?.date, '2025-12-27');
    assert.equal(franchise?.label, 'franchise à retenir (FRT)');
    assert.equal(franchise?.rawText, undefined);
    assert.equal(franchise?.careExpenseId, undefined);

    const versement = lines.find(
      (line) =>
        line.natureCode === 'PH7' &&
        line.reference === '0010-2536410005252',
    );
    assert.ok(versement);
    assert.equal(versement?.validationStatus, 'a_valider');
    assert.equal(versement?.amountCents, 72);
    assert.equal(firstPendingImportedLineId(lines), versement?.id);
    assert.equal(
      lines.some(
        (line) =>
          line.validationStatus === 'a_valider' && line.natureCode === 'FRT',
      ),
      false,
    );
  });

  it('laisse une retenue déjà prélevée à valider', () => {
    const lines = buildImportedExtractedLines({
      batchId: 'batch-1',
      drafts: [
        {
          proofType: 'releve_cpam',
          date: '2026-11-04',
          amountCents: -1200,
          label: 'franchise différée pharmacie (FRT)',
          natureCode: 'FRT',
          role: 'retenue_prelevee',
          section: 'remboursements',
          confidence: 0.9,
          ocrSource: 'pdf',
        },
      ],
      createId: sequentialIds(),
    });
    assert.equal(lines[0]?.validationStatus, 'a_valider');
    assert.equal(lines[0]?.amountCents, -1200);
  });

  it('enregistre une FRT Excel reconnue par l’intitulé', () => {
    const lines = buildImportedExtractedLines({
      batchId: 'batch-xls',
      drafts: [
        {
          proofType: 'releve_cpam',
          date: '2025-12-27',
          amountCents: -100,
          label: 'franchise à retenir (FRT)',
          natureCode: 'FRT',
          reference: '0010-2536410005252',
          confidence: 0.8,
          ocrSource: 'excel',
          rawText: 'texte excel',
        },
      ],
      createId: sequentialIds(),
    });
    assert.equal(lines[0]?.validationStatus, 'classee');
    assert.equal(lines[0]?.role, 'retenue_constatee');
    assert.equal(lines[0]?.amountCents, -100);
    assert.equal(lines[0]?.rawText, undefined);
  });

  it('le lot annulable contient aussi les lignes déjà classées', () => {
    const lines: ExtractedLine[] = buildImportedExtractedLines({
      batchId: 'batch-cancel',
      drafts: [
        {
          proofType: 'releve_cpam',
          amountCents: 72,
          label: 'PHARMACIE (PH7)',
          role: 'versement_assure',
          section: 'remboursements',
          confidence: 0.9,
          ocrSource: 'pdf',
        },
        {
          proofType: 'releve_cpam',
          amountCents: -100,
          label: 'franchise à retenir (FRT)',
          role: 'retenue_constatee',
          confidence: 0.9,
          ocrSource: 'pdf',
        },
      ],
      createId: sequentialIds(),
    });
    assert.deepEqual(lineIdsInBatch(lines, 'batch-cancel'), [
      lines[0]?.id,
      lines[1]?.id,
    ]);
    assert.equal(lines[1]?.validationStatus, 'classee');
  });

  it('conserve la date du virement d’un import mutuelle', () => {
    const lines = buildImportedExtractedLines({
      batchId: 'batch-mut',
      drafts: [
        {
          proofType: 'releve_mutuelle',
          date: '2026-01-15',
          paymentDate: '2026-01-20',
          amountCents: 1250,
          label: 'Consultation généraliste',
          reference: 'MUT-1',
          confidence: 0.95,
          ocrSource: 'excel',
        },
      ],
      createId: sequentialIds(),
    });
    assert.equal(lines[0]?.date, '2026-01-15');
    assert.equal(lines[0]?.paymentDate, '2026-01-20');
    assert.equal(lines[0]?.rawText, undefined);
  });
});
