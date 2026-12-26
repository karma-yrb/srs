import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';
import {
  buildCpamLotCalculation,
  cpamGroupClassifyMeta,
  cpamGroupLinkBannerMessage,
  cpamGroupPrincipalAmountLabel,
  cpamLinkHeaderAmountLabel,
  cpamPrincipalAmountCents,
  cpamReimbursementAmountLabel,
  datesForCpamLine,
  datesForCpamReimbursement,
  formatCpamDateRows,
} from './cpamScreenDisplay';
import {
  groupComparableAmountCents,
  groupLinesByReference,
} from '@/domain/cpam/cpamMatching';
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

    const tooLate = datesForCpamLine({
      line: pss!,
      pendingBankLines: [
        {
          id: 'bank-late',
          batchId: 'bank-batch',
          proofType: 'virement_banque',
          date: '2026-11-15',
          amountCents: 900,
          confidence: 0.9,
          ocrSource: 'pdf',
          validationStatus: 'a_valider',
        },
      ],
    });
    assert.equal(tooLate.bankCreditDate, undefined);

    const zeroLot = datesForCpamLine({
      line: {
        ...pss!,
        paymentTotalCents: 0,
      },
      pendingBankLines: [
        {
          id: 'bank-zero',
          batchId: 'bank-batch',
          proofType: 'virement_banque',
          date: '2026-11-04',
          amountCents: 0,
          confidence: 0.9,
          ocrSource: 'pdf',
          validationStatus: 'a_valider',
        },
      ],
    });
    assert.equal(zeroLot.bankCreditDate, undefined);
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

    // En revanche, un vrai net 0,00 € (versement annulé par une retenue) affiche 0,00 €.
    const netZeroLabel = cpamReimbursementAmountLabel({
      reimbursement: {
        id: 'cpam-net-zero',
        careExpenseId: 'care-zero',
        amountCents: 0,
        status: 'recu',
      },
      lines: [
        {
          id: 'l-act',
          batchId: 'b1',
          proofType: 'releve_cpam',
          careExpenseId: 'care-zero',
          amountCents: 100,
          role: 'versement_assure',
          confidence: 1,
          ocrSource: 'pdf',
          validationStatus: 'classee',
        },
        {
          id: 'l-ret',
          batchId: 'b2',
          proofType: 'releve_cpam',
          careExpenseId: 'care-zero',
          amountCents: -100,
          role: 'retenue_prelevee',
          confidence: 1,
          ocrSource: 'pdf',
          validationStatus: 'classee',
        },
      ],
    });
    assert.equal(netZeroLabel, centsToEuroLabel(0));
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

function excelCpamLine(
  partial: Partial<ExtractedLine> & Pick<ExtractedLine, 'id'>,
): ExtractedLine {
  return {
    batchId: 'batch-excel',
    proofType: 'releve_cpam',
    confidence: 0.9,
    validationStatus: 'a_classer',
    ocrSource: 'excel',
    ...partial,
  };
}

describe('affichage opération CPAM agrégée', () => {
  const group = groupLinesByReference([
    excelCpamLine({
      id: 'ph',
      reference: '0010-2536410005252',
      amountCents: 780,
      date: '2026-04-27',
      label: 'Pharmacie PH7',
    }),
    excelCpamLine({
      id: 'hd',
      reference: '0010-2536410005252',
      amountCents: 66,
      date: '2026-04-27',
      label: 'Honoraire',
    }),
    excelCpamLine({
      id: 'frt',
      reference: '0010-2536410005252',
      amountCents: -50,
      date: '2026-04-27',
      label: 'Franchise',
    }),
  ])[0];

  it('affiche le net 7,96 €, pas le comparable 8,46 €', () => {
    assert.equal(group.totalVersedCents, 796);
    assert.equal(groupComparableAmountCents(group), 846);
    assert.equal(cpamGroupPrincipalAmountLabel(group), centsToEuroLabel(796));
    assert.equal(
      cpamGroupClassifyMeta(group, false),
      'Opération CPAM · 3 lignes · —',
    );
    assert.doesNotMatch(cpamGroupClassifyMeta(group, false), /comparable|8,46/);
    const banner = cpamGroupLinkBannerMessage(group, 3);
    assert.match(banner, /Versé net /);
    assert.ok(banner.includes(centsToEuroLabel(796)));
    assert.doesNotMatch(banner, /comparable|8,46/);
    assert.doesNotMatch(banner, /0,00/);
  });

  it('affiche le net 7,96 € dans l’en-tête de rattachement, pas la 1re ligne 7,80 €', () => {
    const firstLine = group.lines[0];
    assert.equal(firstLine.amountCents, 780);
    assert.equal(
      cpamLinkHeaderAmountLabel(firstLine, group),
      centsToEuroLabel(796),
    );
    assert.notEqual(
      cpamLinkHeaderAmountLabel(firstLine, group),
      centsToEuroLabel(780),
    );
    assert.doesNotMatch(
      cpamLinkHeaderAmountLabel(firstLine, group) ?? '',
      /7,80|8,46|comparable|0,00/,
    );
    const summarySource = readFileSync(
      join(
        dirname(fileURLToPath(import.meta.url)),
        '../components/preuves/LinkLineSummary.tsx',
      ),
      'utf8',
    );
    const lierSource = readFileSync(
      join(dirname(fileURLToPath(import.meta.url)), '../app/preuves/lier.tsx'),
      'utf8',
    );
    assert.match(summarySource, /cpamLinkHeaderAmountLabel\(line, refGroup\)/);
    assert.match(lierSource, /LinkLineSummary/);
    assert.doesNotMatch(
      summarySource,
      /summaryMeta[\s\S]{0,200}cpamPrincipalAmountLabel\(line\)/,
    );
  });

  it('n’affiche pas 0,00 € si le net du lot est nul', () => {
    const zeroGroup = groupLinesByReference([
      excelCpamLine({
        id: 'a',
        reference: '0010-99',
        amountCents: 780,
        date: '2026-04-27',
        label: 'Versement',
      }),
      excelCpamLine({
        id: 'b',
        reference: '0010-99',
        amountCents: -780,
        date: '2026-04-27',
        label: 'Retenue',
      }),
    ])[0];
    assert.equal(zeroGroup.totalVersedCents, 0);
    assert.equal(
      cpamGroupPrincipalAmountLabel(zeroGroup),
      centsToEuroLabel(780),
    );
    assert.doesNotMatch(
      cpamGroupLinkBannerMessage(zeroGroup, 2),
      /0,00|comparable/,
    );
    assert.equal(
      cpamLinkHeaderAmountLabel(zeroGroup.lines[0], zeroGroup),
      centsToEuroLabel(780),
    );
    assert.doesNotMatch(
      cpamLinkHeaderAmountLabel(zeroGroup.lines[0], zeroGroup) ?? '',
      /0,00|comparable/,
    );
  });
});
