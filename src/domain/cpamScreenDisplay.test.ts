import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';
import {
  buildCpamLotCalculation,
  cpamPrincipalAmountCents,
  cpamReimbursementAmountLabel,
  datesForCpamLine,
  datesForCpamReimbursement,
  formatCpamDateRows,
} from './cpamScreenDisplay';
import { parseCpamReleveForImport } from '@/ocr/parseCpamReleve';
import type { ExtractedLine, ProofBatch } from '@/types/preuve';
import type { CareExpense, CpamReimbursement } from '@/types/remboursement';
import { centsToEuroLabel } from '@/utils/money';

const fixtureDir = join(
  dirname(fileURLToPath(import.meta.url)),
  '../ocr/__fixtures__',
);

function importedNovemberLines(): {
  lines: ExtractedLine[];
  batch: ProofBatch;
} {
  const text = readFileSync(
    join(fixtureDir, 'releve-cpam-ameli-novembre-2026.txt'),
    'utf8',
  );
  const imported = parseCpamReleveForImport(text, { activeFirstName: 'Alpha' });
  const batch: ProofBatch = {
    id: 'batch-nov',
    proofType: 'releve_cpam',
    createdAt: '2026-11-20T00:00:00.000Z',
    paymentTotals: imported.paymentTotals,
  };
  const lines: ExtractedLine[] = imported.rows.map((row, index) => ({
    id: `l-${index}`,
    batchId: batch.id,
    proofType: 'releve_cpam',
    date: row.date,
    amountCents: row.amountCents,
    label: row.label,
    reference: row.reference,
    natureCode: row.natureCode,
    beneficiaryId: 'ben-1',
    confidence: row.confidence,
    ocrSource: 'pdf',
    validationStatus: 'a_valider',
    paidCents: row.paidCents,
    baseCents: row.baseCents,
    ratePercent: row.ratePercent,
    section: row.section,
    role: row.role,
    paymentDate: row.paymentDate,
    paymentTotalCents: row.paymentTotalCents,
  }));
  return { lines, batch };
}

describe('cpamScreenDisplay', () => {
  it('sépare date d’acte, versement Ameli et crédit bancaire', () => {
    const { lines } = importedNovemberLines();
    const pss = lines.find((line) => line.natureCode === 'PSS');
    assert.ok(pss);
    const dates = datesForCpamLine({
      line: pss!,
      pendingBankLines: [
        {
          id: 'bank-line',
          batchId: 'bank-batch',
          proofType: 'virement_banque',
          date: '2026-11-05',
          amountCents: 900,
          confidence: 0.9,
          ocrSource: 'pdf',
          validationStatus: 'a_valider',
        },
      ],
    });
    assert.equal(dates.actDate, '2026-10-20');
    assert.equal(dates.ameliPaymentDate, '2026-11-04');
    assert.equal(dates.bankCreditDate, '2026-11-05');
    const rows = formatCpamDateRows(dates);
    assert.deepEqual(
      rows.map((row) => row.label),
      [
        'Date de l’acte',
        'Date du versement Ameli',
        'Date du crédit bancaire',
      ],
    );
  });

  it('calcule le lot du 4 novembre : 50 € à 60 % = 30 €, retenues −21 €, net 9 €', () => {
    const { lines, batch } = importedNovemberLines();
    const pss = lines.find((line) => line.natureCode === 'PSS');
    assert.ok(pss);
    const calc = buildCpamLotCalculation({
      line: pss,
      allLines: lines,
      batches: [batch],
    });
    assert.ok(calc);
    assert.equal(calc?.baseCents, 5000);
    assert.equal(calc?.ratePercent, 60);
    assert.equal(calc?.versedCents, 3000);
    assert.equal(calc?.withheldCents, -2100);
    assert.equal(calc?.netCents, 900);
    assert.ok((calc?.withholdings.length ?? 0) >= 7);
    assert.ok(calc?.withholdings.every((item) => item.amountCents < 0));
    assert.match(calc?.summary ?? '', /50/);
    assert.match(calc?.summary ?? '', /60 %/);
    assert.match(calc?.summary ?? '', /9/);
  });

  it('n’affiche pas 0,00 € si le versé ou le total du lot existe', () => {
    assert.equal(
      cpamPrincipalAmountCents({
        proofType: 'releve_cpam',
        amountCents: 0,
        paymentTotalCents: 900,
        paidCents: 5000,
        section: 'remboursements',
        role: 'versement_assure',
      }),
      900,
    );
    assert.equal(
      cpamPrincipalAmountCents({
        proofType: 'releve_cpam',
        amountCents: 3000,
        paymentTotalCents: 900,
        paidCents: 5000,
      }),
      3000,
    );
    const reimbursement: CpamReimbursement = {
      id: 'cpam-0',
      careExpenseId: 'care-1',
      amountCents: 0,
      status: 'attendu',
    };
    const label = cpamReimbursementAmountLabel({
      reimbursement,
      lines: [
        {
          id: 'l1',
          batchId: 'b1',
          proofType: 'releve_cpam',
          careExpenseId: 'care-1',
          amountCents: 3000,
          paymentTotalCents: 900,
          confidence: 1,
          ocrSource: 'pdf',
          validationStatus: 'classee',
        },
      ],
    });
    assert.equal(label, centsToEuroLabel(3000));
  });

  it('garde les trois dates d’un remboursement d’exemple', () => {
    const care: CareExpense = {
      id: 'care-1',
      beneficiaryId: 'ben-1',
      label: 'Consultation',
      careDate: '2026-12-02',
      amountPaidCents: 3000,
      status: 'cpam_vire',
    };
    const reimbursement: CpamReimbursement = {
      id: 'cpam-1',
      careExpenseId: 'care-1',
      amountCents: 1670,
      paymentDate: '2026-12-05',
      status: 'recu',
    };
    const dates = datesForCpamReimbursement({
      reimbursement,
      care,
      lines: [],
      transfers: [
        {
          id: 'bank-1',
          receivedAt: '2026-12-05',
          amountCents: 1670,
          label: 'CPAM',
          source: 'cpam',
          linkedReimbursementIds: ['cpam-1'],
        },
      ],
    });
    assert.equal(dates.actDate, '2026-12-02');
    assert.equal(dates.ameliPaymentDate, '2026-12-05');
    assert.equal(dates.bankCreditDate, '2026-12-05');
  });
});
