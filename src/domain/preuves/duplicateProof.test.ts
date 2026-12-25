import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  countDuplicateDrafts,
  describeDuplicateMatch,
  duplicateImportMessage,
  duplicateImportTitle,
  findDuplicateLines,
  formatDuplicateImportItems,
  listDuplicateDrafts,
  normalizeProofLabel,
  proofDuplicateKey,
} from '@/domain/preuves/duplicateProof';
import type { ExtractedLine } from '@/types/preuve';

function line(
  partial: Partial<ExtractedLine> & Pick<ExtractedLine, 'id'>,
): ExtractedLine {
  return {
    batchId: 'batch-1',
    proofType: 'releve_cpam',
    confidence: 0.9,
    validationStatus: 'a_classer',
    ocrSource: 'excel',
    beneficiaryId: 'ben-1',
    date: '2026-04-27',
    amountCents: 1670,
    label: 'Consultation générale',
    ...partial,
  };
}

const cpamDraft = {
  date: '2026-04-27',
  amountCents: 1670,
  label: 'Consultation générale',
  beneficiaryId: 'ben-1',
  proofType: 'releve_cpam' as const,
};

describe('normalizeProofLabel / proofDuplicateKey', () => {
  it('normalise accents et ponctuation', () => {
    assert.equal(
      normalizeProofLabel('Cons. Générale !!'),
      'cons generale',
    );
  });

  it('distingue deux réfs différentes', () => {
    const a = proofDuplicateKey({
      date: '27/04/2026',
      amountCents: 100,
      label: 'HD7',
      reference: '0010-111',
      beneficiaryId: 'ben-1',
      proofType: 'releve_cpam',
    });
    const b = proofDuplicateKey({
      date: '2026-04-27',
      amountCents: 100,
      label: 'HD7',
      reference: '0010-222',
      beneficiaryId: 'ben-1',
      proofType: 'releve_cpam',
    });
    assert.ok(a);
    assert.ok(b);
    assert.notEqual(a, b);
  });

  it('distingue deux types de preuve', () => {
    const cpam = proofDuplicateKey({
      ...cpamDraft,
    });
    const paiement = proofDuplicateKey({
      ...cpamDraft,
      proofType: 'paiement_soin',
    });
    assert.ok(cpam);
    assert.ok(paiement);
    assert.notEqual(cpam, paiement);
  });
});

describe('findDuplicateLines / countDuplicateDrafts', () => {
  it('détecte un doublon et ignore les lignes ignoree', () => {
    const existing = [
      line({ id: '1', label: 'Cons. Générale !!' }),
      line({
        id: '2',
        label: 'Cons. Générale !!',
        validationStatus: 'ignoree',
      }),
    ];
    const matches = findDuplicateLines(
      {
        date: '2026-04-27',
        amountCents: 1670,
        label: 'cons generale',
        beneficiaryId: 'ben-1',
        proofType: 'releve_cpam',
      },
      existing,
      { excludeLineId: '99' },
    );
    assert.equal(matches.length, 1);
    assert.equal(matches[0].id, '1');
  });

  it('ne compare pas une ligne CPAM à une dépense de même clé', () => {
    const existing = [
      line({
        id: 'pay-1',
        proofType: 'paiement_soin',
        validationStatus: 'classee',
      }),
    ];
    const matches = findDuplicateLines(cpamDraft, existing);
    assert.equal(matches.length, 0);
    assert.equal(countDuplicateDrafts([cpamDraft], existing, 'ben-1'), 0);
  });

  it('ne compare pas CPAM, mutuelle et virement entre eux', () => {
    const existing = [
      line({ id: 'mut-1', proofType: 'releve_mutuelle' }),
      line({ id: 'vir-1', proofType: 'virement_banque' }),
    ];
    assert.equal(findDuplicateLines(cpamDraft, existing).length, 0);
    assert.equal(
      findDuplicateLines(
        { ...cpamDraft, proofType: 'releve_mutuelle' },
        [line({ id: 'cpam-1' })],
      ).length,
      0,
    );
  });

  it('compte doublons existants du même type + auto-doublons du lot', () => {
    const existing = [line({ id: '1' })];
    const drafts = [
      cpamDraft,
      cpamDraft,
      {
        date: '2026-05-01',
        amountCents: 500,
        label: 'Autre',
        beneficiaryId: 'ben-1',
        proofType: 'releve_cpam' as const,
      },
    ];
    assert.equal(countDuplicateDrafts(drafts, existing, 'ben-1'), 2);
    const hits = listDuplicateDrafts(drafts, existing, 'ben-1');
    assert.equal(hits.length, 2);
    assert.equal(hits[0].cause, 'recorded');
    assert.equal(hits[1].cause, 'recorded');
  });

  it('signale une répétition dans le lot sans preuve déjà enregistrée', () => {
    const drafts = [cpamDraft, cpamDraft];
    const hits = listDuplicateDrafts(drafts, [], 'ben-1');
    assert.equal(hits.length, 1);
    assert.equal(hits[0].cause, 'batch');
    assert.equal(hits[0].index, 1);
  });

  it('traite une saisie sans réf comme doublon d’un import avec réf', () => {
    const existing = [line({ id: 'manual', reference: undefined })];
    const matches = findDuplicateLines(
      {
        date: '2026-04-27',
        amountCents: 1670,
        label: 'Consultation générale',
        reference: '0034-1',
        beneficiaryId: 'ben-1',
        proofType: 'releve_cpam',
      },
      existing,
    );
    assert.equal(matches.length, 1);
  });

  it('liste les lignes et plafonne le reliquat', () => {
    const hits = listDuplicateDrafts(
      [
        cpamDraft,
        cpamDraft,
        { ...cpamDraft, date: '2026-04-28' },
        { ...cpamDraft, date: '2026-04-28' },
      ],
      [],
      'ben-1',
    );
    const formatted = formatDuplicateImportItems(hits, 1);
    assert.equal(formatted.items.length, 1);
    assert.match(formatted.items[0], /déjà vue dans ces fichiers/);
    assert.match(formatted.moreLabel ?? '', /1 autre/);
    assert.equal(duplicateImportTitle(1), '1 doublon dans cet import');
    assert.equal(duplicateImportTitle(3), '3 doublons dans cet import');
    assert.doesNotMatch(duplicateImportMessage('Camille'), /normalisé/);
  });

  it('décrit le type et la référence de la preuve déjà connue', () => {
    const summary = describeDuplicateMatch(
      line({ id: '1', reference: '0034-1', validationStatus: 'classee' }),
    );
    assert.match(summary, /Remboursements annoncés · CPAM/);
    assert.match(summary, /réf 0034-1/);
    assert.match(summary, /déjà classée/);
  });
});

describe('retenues CPAM et numéro d’opération', () => {
  const retenue = {
    date: '2026-10-15',
    amountCents: -100,
    label: 'franchise différée pharmacie (FRT)',
    reference: '8954-2630880004999',
    beneficiaryId: 'ben-1',
    proofType: 'releve_cpam' as const,
    natureCode: 'FRT',
    role: 'retenue_prelevee' as const,
  };

  it('ne compte pas deux retenues du même jour si les numéros diffèrent', () => {
    const drafts = [
      { ...retenue, operationNumber: '2600000001' },
      { ...retenue, operationNumber: '2600000002' },
    ];
    assert.equal(countDuplicateDrafts(drafts, [], 'ben-1'), 0);
    assert.notEqual(
      proofDuplicateKey(drafts[0]),
      proofDuplicateKey(drafts[1]),
    );
  });

  it('garde l’alerte si la même retenue revient avec le même numéro', () => {
    const drafts = [
      { ...retenue, operationNumber: '2600000001' },
      { ...retenue, operationNumber: '2600000001' },
    ];
    const hits = listDuplicateDrafts(drafts, [], 'ben-1');
    assert.equal(hits.length, 1);
    assert.equal(hits[0]?.cause, 'batch');

    const existing = [
      line({
        id: 'retenue-1',
        date: retenue.date,
        amountCents: retenue.amountCents,
        label: retenue.label,
        reference: retenue.reference,
        natureCode: 'FRT',
        role: 'retenue_prelevee',
        operationNumber: '2600000001',
      }),
    ];
    assert.equal(
      findDuplicateLines(
        { ...retenue, operationNumber: '2600000001' },
        existing,
      ).length,
      1,
    );
  });

  it('laisse un ancien enregistrement sans numéro compatible', () => {
    const existing = [
      line({
        id: 'retenue-old',
        date: retenue.date,
        amountCents: retenue.amountCents,
        label: retenue.label,
        reference: retenue.reference,
        natureCode: 'FRT',
        role: 'retenue_prelevee',
      }),
    ];
    assert.equal(
      findDuplicateLines(
        { ...retenue, operationNumber: '2600000001' },
        existing,
      ).length,
      1,
    );
  });

  it('ne change pas la règle des consultations ni des pharmacies', () => {
    const consultation = {
      date: '2026-10-15',
      amountCents: 3000,
      label: 'TELESEANCE (PSS)',
      reference: '8954-2630880004999',
      beneficiaryId: 'ben-1',
      proofType: 'releve_cpam' as const,
      natureCode: 'PSS',
      role: 'versement_assure' as const,
    };
    assert.equal(
      countDuplicateDrafts(
        [
          { ...consultation, operationNumber: '2600000001' },
          { ...consultation, operationNumber: '2600000002' },
        ],
        [],
        'ben-1',
      ),
      1,
    );

    const pharmacie = {
      ...consultation,
      amountCents: 780,
      label: 'PHARMACIE (PH7)',
      natureCode: 'PH7',
    };
    assert.equal(
      countDuplicateDrafts(
        [
          { ...pharmacie, operationNumber: '2600000001' },
          { ...pharmacie, operationNumber: '2600000002' },
        ],
        [],
        'ben-1',
      ),
      1,
    );
  });

  it('garde l’alerte des franchises à retenir et des honoraires sans numéro hors document', () => {
    const franchise = {
      date: '2026-10-24',
      amountCents: -100,
      label: 'franchise à retenir (FRT)',
      reference: '0010-2630110008252',
      beneficiaryId: 'ben-1',
      proofType: 'releve_cpam' as const,
      natureCode: 'FRT',
      role: 'retenue_constatee' as const,
    };
    assert.equal(countDuplicateDrafts([franchise, franchise], [], 'ben-1'), 1);

    const honoraire = {
      date: '2026-10-24',
      amountCents: 66,
      label: 'HONOR. DISPENS. (HD7)',
      reference: '0010-2630110008252',
      beneficiaryId: 'ben-1',
      proofType: 'releve_cpam' as const,
      natureCode: 'HD7',
      role: 'acte_information' as const,
    };
    assert.equal(countDuplicateDrafts([honoraire, honoraire], [], 'ben-1'), 1);
  });
});

describe('relevé CPAM : pas de doublon interne au même document', () => {
  const franchise = {
    date: '2026-01-30',
    amountCents: -100,
    label: 'franchise à retenir (FRT)',
    reference: '0010-2603360006750',
    beneficiaryId: 'ben-1',
    proofType: 'releve_cpam' as const,
    natureCode: 'FRT',
    role: 'retenue_constatee' as const,
  };

  it('n’alerte pas deux retenues identiques du même relevé', () => {
    const drafts = [
      { ...franchise, sourceDocumentId: 'file-releve-a' },
      { ...franchise, sourceDocumentId: 'file-releve-a' },
    ];
    assert.equal(countDuplicateDrafts(drafts, [], 'ben-1'), 0);
    assert.equal(listDuplicateDrafts(drafts, [], 'ben-1').length, 0);
  });

  it('alerte « déjà enregistrée » au réimport du même relevé', () => {
    const existing = [
      line({
        id: 'frt-1',
        date: franchise.date,
        amountCents: franchise.amountCents,
        label: franchise.label,
        reference: franchise.reference,
        natureCode: 'FRT',
        role: 'retenue_constatee',
        sourceDocumentId: 'file-releve-a',
        validationStatus: 'classee',
      }),
      line({
        id: 'frt-2',
        date: franchise.date,
        amountCents: franchise.amountCents,
        label: franchise.label,
        reference: franchise.reference,
        natureCode: 'FRT',
        role: 'retenue_constatee',
        sourceDocumentId: 'file-releve-a',
        validationStatus: 'classee',
      }),
    ];
    const drafts = [
      { ...franchise, sourceDocumentId: 'file-releve-a-reimport' },
      { ...franchise, sourceDocumentId: 'file-releve-a-reimport' },
    ];
    const hits = listDuplicateDrafts(drafts, existing, 'ben-1');
    assert.equal(hits.length, 2);
    assert.equal(hits[0]?.cause, 'recorded');
    assert.equal(hits[1]?.cause, 'recorded');
    assert.equal(
      findDuplicateLines(
        { ...franchise, sourceDocumentId: 'file-releve-a' },
        existing,
        { excludeLineId: 'frt-1' },
      ).length,
      0,
    );
  });

  it('alerte encore deux PDF identiques dans le même envoi', () => {
    const drafts = [
      { ...franchise, sourceDocumentId: 'file-pdf-1' },
      { ...franchise, sourceDocumentId: 'file-pdf-2' },
    ];
    const hits = listDuplicateDrafts(drafts, [], 'ben-1');
    assert.equal(hits.length, 1);
    assert.equal(hits[0]?.cause, 'batch');
    assert.equal(hits[0]?.index, 1);
  });

  it('ne change pas la règle des paiements, de la mutuelle ni de la banque', () => {
    const paiement = {
      date: '2026-01-30',
      amountCents: 780,
      label: 'Pharmacie',
      beneficiaryId: 'ben-1',
      proofType: 'paiement_soin' as const,
      sourceDocumentId: 'file-same',
    };
    assert.equal(countDuplicateDrafts([paiement, paiement], [], 'ben-1'), 1);

    const mutuelle = {
      ...paiement,
      proofType: 'releve_mutuelle' as const,
      label: 'Consultation',
    };
    assert.equal(countDuplicateDrafts([mutuelle, mutuelle], [], 'ben-1'), 1);

    const banque = {
      ...paiement,
      proofType: 'virement_banque' as const,
      label: 'Virement CPAM',
    };
    assert.equal(countDuplicateDrafts([banque, banque], [], 'ben-1'), 1);
  });
});
