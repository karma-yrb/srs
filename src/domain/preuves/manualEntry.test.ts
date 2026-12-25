import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { findRecordedManualDuplicates } from '@/domain/preuves/duplicateProof';
import {
  EMPTY_MANUAL_ENTRY_FORM,
  findManualEntryDuplicates,
  parseManualEntry,
  sortCareSuggestionsByDateAndAmount,
} from '@/domain/preuves/manualEntry';
import type { ExtractedLine } from '@/types/preuve';

function line(
  partial: Partial<ExtractedLine> & Pick<ExtractedLine, 'id'>,
): ExtractedLine {
  return {
    batchId: 'batch-1',
    proofType: 'paiement_soin',
    confidence: 1,
    validationStatus: 'classee',
    ocrSource: 'manual',
    beneficiaryId: 'ben-1',
    date: '2026-03-10',
    amountCents: 2500,
    label: 'Consultation fictive',
    ...partial,
  };
}

describe('parseManualEntry', () => {
  it('accepte une dépense minimale', () => {
    const parsed = parseManualEntry('paiement_soin', {
      ...EMPTY_MANUAL_ENTRY_FORM,
      date: '10/03/2026',
      amount: '25,00',
      label: 'Consultation fictive',
      category: 'generaliste',
    });
    assert.equal(parsed.ok, true);
    if (parsed.ok) {
      assert.equal(parsed.draft.date, '2026-03-10');
      assert.equal(parsed.draft.amountCents, 2500);
      assert.equal(parsed.draft.category, 'generaliste');
    }
  });

  it('exige les deux dates CPAM, sans recopier l’acte sur le versement', () => {
    const missing = parseManualEntry('releve_cpam', {
      ...EMPTY_MANUAL_ENTRY_FORM,
      date: '10/03/2026',
      amount: '16,70',
      label: 'Consultation fictive',
    });
    assert.equal(missing.ok, false);

    const ok = parseManualEntry('releve_cpam', {
      ...EMPTY_MANUAL_ENTRY_FORM,
      date: '10/03/2026',
      paymentDate: '12/03/2026',
      amount: '16,70',
      label: 'Consultation fictive',
    });
    assert.equal(ok.ok, true);
    if (ok.ok) {
      assert.equal(ok.draft.date, '2026-03-10');
      assert.equal(ok.draft.paymentDate, '2026-03-12');
      assert.equal(ok.draft.reference, undefined);
    }
  });

  it('exige la référence mutuelle', () => {
    const missing = parseManualEntry('releve_mutuelle', {
      ...EMPTY_MANUAL_ENTRY_FORM,
      date: '10/03/2026',
      paymentDate: '20/03/2026',
      amount: '8,00',
      label: 'Consultation fictive',
    });
    assert.equal(missing.ok, false);
  });

  it('dérive l’intitulé d’un virement depuis CPAM ou mutuelle', () => {
    const parsed = parseManualEntry('virement_banque', {
      ...EMPTY_MANUAL_ENTRY_FORM,
      date: '13/03/2026',
      amount: '16,70',
      bankSource: 'cpam',
    });
    assert.equal(parsed.ok, true);
    if (parsed.ok) {
      assert.equal(parsed.draft.label, 'Virement CPAM');
      assert.equal(parsed.draft.bankSource, 'cpam');
    }
  });
});

describe('doublon saisie manuelle puis import', () => {
  it('refuse une seconde saisie même date, montant, intitulé', () => {
    const parsed = parseManualEntry('paiement_soin', {
      ...EMPTY_MANUAL_ENTRY_FORM,
      date: '10/03/2026',
      amount: '25',
      label: 'Consultation fictive',
      category: 'generaliste',
    });
    assert.equal(parsed.ok, true);
    if (!parsed.ok) return;
    const matches = findManualEntryDuplicates(
      parsed.draft,
      [line({ id: 'manual-1' })],
      'ben-1',
    );
    assert.equal(matches.length, 1);
  });

  it('n’avale pas une ligne CPAM parce qu’une dépense manuelle a la même clé', () => {
    const imported = findRecordedManualDuplicates(
      {
        date: '2026-03-10',
        amountCents: 2500,
        label: 'Consultation fictive',
        beneficiaryId: 'ben-1',
        proofType: 'releve_cpam',
      },
      [line({ id: 'manual-1' })],
      'ben-1',
    );
    assert.equal(imported.length, 0);
  });

  it('reconnaît l’import du même soin malgré une réf CPAM absente à la saisie', () => {
    const existing = [
      line({
        id: 'manual-cpam',
        proofType: 'releve_cpam',
        amountCents: 1670,
        paymentDate: '2026-03-12',
      }),
    ];
    const imported = findRecordedManualDuplicates(
      {
        date: '2026-03-10',
        amountCents: 1670,
        label: 'Consultation fictive',
        reference: '0010-999',
        beneficiaryId: 'ben-1',
        proofType: 'releve_cpam',
      },
      existing,
      'ben-1',
    );
    assert.equal(imported.length, 1);
  });

  it('refuse une retenue manuelle seulement si le numéro d’opération est le même', () => {
    const existing = [
      line({
        id: 'retenue-a',
        proofType: 'releve_cpam',
        ocrSource: 'pdf',
        date: '2026-10-15',
        amountCents: -100,
        label: 'franchise différée pharmacie (FRT)',
        reference: '8954-1',
        natureCode: 'FRT',
        role: 'retenue_prelevee',
        operationNumber: '2600000001',
        validationStatus: 'a_classer',
      }),
    ];
    const draft = {
      proofType: 'releve_cpam' as const,
      date: '2026-10-15',
      paymentDate: '2026-11-04',
      amountCents: -100,
      label: 'franchise différée pharmacie (FRT)',
      reference: '8954-1',
    };
    assert.equal(
      findManualEntryDuplicates(
        { ...draft, operationNumber: '2600000001' },
        existing,
        'ben-1',
      ).length,
      1,
    );
    assert.equal(
      findManualEntryDuplicates(
        { ...draft, operationNumber: '2600000002' },
        existing,
        'ben-1',
      ).length,
      0,
    );
  });

  it('ne fusionne pas deux réfs CPAM distinctes', () => {
    const existing = [
      line({
        id: 'hd7-a',
        proofType: 'releve_cpam',
        ocrSource: 'pdf',
        label: 'HD7',
        amountCents: 100,
        reference: '0010-111',
      }),
    ];
    const imported = findRecordedManualDuplicates(
      {
        date: '2026-03-10',
        amountCents: 100,
        label: 'HD7',
        reference: '0010-222',
        beneficiaryId: 'ben-1',
        proofType: 'releve_cpam',
      },
      existing,
      'ben-1',
    );
    assert.equal(imported.length, 0);
  });
});

describe('sortCareSuggestionsByDateAndAmount', () => {
  it('trie par date puis montant', () => {
    const sorted = sortCareSuggestionsByDateAndAmount([
      { care: { careDate: '2026-03-12', amountPaidCents: 1000 } },
      { care: { careDate: '2026-03-10', amountPaidCents: 2500 } },
      { care: { careDate: '2026-03-10', amountPaidCents: 800 } },
    ]);
    assert.deepEqual(
      sorted.map((item) => [item.care.careDate, item.care.amountPaidCents]),
      [
        ['2026-03-10', 800],
        ['2026-03-10', 2500],
        ['2026-03-12', 1000],
      ],
    );
  });
});
