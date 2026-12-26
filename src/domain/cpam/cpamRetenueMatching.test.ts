import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';
import {
  extractRetenueNature,
  isCpamPreleveeRetenue,
  isDeferredCpamRetenue,
  isImmediateCpamRetenue,
  matchRetenueToCares,
  resolveRetenueActDate,
} from './cpamRetenueMatching';
import type { ExtractedLine } from '@/types/preuve';
import type { CareExpense, CpamReimbursement } from '@/types/remboursement';

function line(
  partial: Partial<ExtractedLine> & Pick<ExtractedLine, 'id'>,
): ExtractedLine {
  return {
    batchId: 'b-cpam',
    proofType: 'releve_cpam',
    beneficiaryId: 'ben-alpha',
    confidence: 0.9,
    validationStatus: 'a_valider',
    ocrSource: 'pdf',
    ...partial,
  };
}

function care(
  partial: Partial<CareExpense> & Pick<CareExpense, 'id' | 'careDate'>,
): CareExpense {
  return {
    beneficiaryId: 'ben-alpha',
    label: 'Soin',
    amountPaidCents: 3000,
    status: 'paye',
    ...partial,
  };
}

describe('cpamRetenueMatching · règles métier', () => {
  it('distingue retenue immédiate, retenue différée et lignes non prélevées', () => {
    const immediate = line({
      id: 'r-imm',
      amountCents: -200,
      natureCode: 'PFH',
      role: 'retenue_prelevee',
      label: 'Participation forfaitaire (PFH)',
      reference: '0051-2628940018272',
    });
    const deferred = line({
      id: 'r-def',
      date: '2026-02-14',
      amountCents: -100,
      natureCode: 'FRT',
      role: 'retenue_prelevee',
      label: 'franchise différée · PHARMACIE (FRT)',
      operationNumber: '2614464117',
      reference: '8954-2630810000001',
    });
    const info = line({
      id: 'r-info',
      date: '2026-02-14',
      amountCents: -100,
      natureCode: 'FRT',
      section: 'pour_information',
      role: 'retenue_constatee',
      label: 'Franchise à retenir (FRT)',
    });
    const act = line({
      id: 'a-1',
      date: '2026-02-14',
      amountCents: 2100,
      natureCode: 'G',
      role: 'versement_assure',
      label: 'Consultation généraliste',
    });

    assert.equal(isCpamPreleveeRetenue(immediate), true);
    assert.equal(isImmediateCpamRetenue(immediate), true);
    assert.equal(isDeferredCpamRetenue(immediate), false);

    assert.equal(isCpamPreleveeRetenue(deferred), true);
    assert.equal(isDeferredCpamRetenue(deferred), true);
    assert.equal(isImmediateCpamRetenue(deferred), false);

    assert.equal(isCpamPreleveeRetenue(info), false);
    assert.equal(isCpamPreleveeRetenue(act), false);
    assert.equal(
      matchRetenueToCares({
        line: info,
        cares: [],
        allLines: [info],
        cpamReimbursements: [],
      }),
      null,
    );
  });

  it('règle 1 · retenue immédiate sans date reprend la date de l’acte de même réf sans fuite d’un autre bloc', () => {
    const otherBlockAct = line({
      id: 'a-other',
      date: '2026-04-02',
      amountCents: 1500,
      natureCode: 'PH7',
      reference: '0010-2600000000001',
      role: 'versement_assure',
    });
    const sameBlockAct = line({
      id: 'a-same',
      date: '2026-04-12',
      amountCents: 2100,
      natureCode: 'G',
      label: 'Consultation généraliste',
      reference: '0051-2600000000002',
      role: 'versement_assure',
    });
    const pfhNoDate = line({
      id: 'r-pfh',
      date: undefined,
      amountCents: -200,
      natureCode: 'PFH',
      label: 'Participation forfaitaire (PFH)',
      reference: '0051-2600000000002',
      role: 'retenue_prelevee',
    });

    const resolved = resolveRetenueActDate(pfhNoDate, [
      otherBlockAct,
      sameBlockAct,
      pfhNoDate,
    ]);
    assert.equal(resolved.date, '2026-04-12');
    assert.equal(resolved.fromSameRef, true);
    assert.equal(resolved.sameRefAct?.id, 'a-same');
  });

  it('règle 1 · retenue immédiate propose le soin déjà rattaché à l’acte de même réf (même avec CPAM existante)', () => {
    const targetCare = care({
      id: 'care-g',
      careDate: '2026-04-12',
      label: 'Consultation généraliste',
      category: 'generaliste',
      status: 'cpam_vire',
    });
    const linkedAct = line({
      id: 'a-same',
      date: '2026-04-12',
      amountCents: 2100,
      natureCode: 'G',
      reference: '0051-2600000000002',
      role: 'versement_assure',
      careExpenseId: 'care-g',
      validationStatus: 'classee',
    });
    const pfh = line({
      id: 'r-pfh',
      amountCents: -200,
      natureCode: 'PFH',
      label: 'Participation forfaitaire (PFH)',
      reference: '0051-2600000000002',
      role: 'retenue_prelevee',
    });
    const cpam: CpamReimbursement = {
      id: 'cpam-1',
      careExpenseId: 'care-g',
      amountCents: 2100,
      reference: '0051-2600000000002',
      status: 'recu',
    };

    const result = matchRetenueToCares({
      line: pfh,
      cares: [targetCare],
      allLines: [linkedAct, pfh],
      cpamReimbursements: [cpam],
      beneficiaryId: 'ben-alpha',
      beneficiaryName: 'Alpha',
    });
    assert.ok(result);
    assert.equal(result?.kind, 'immediate');
    assert.equal(result?.status, 'unique');
    assert.deepEqual(
      result?.matches.map((c) => c.id),
      ['care-g'],
    );
    assert.equal(result?.keys.actDate, '2026-04-12');
    assert.equal(result?.keys.actDateFromSameRef, true);
    assert.equal(result?.keys.reference, '0051-2600000000002');
    assert.equal(result?.keys.beneficiaryName, 'Alpha');
  });

  it('règle 2 & 3 · retenue différée plusieurs mois après : 1 seul soin trouvé (même avec CPAM existante), clés complètes, sans probabilité', () => {
    const oldPharmacyCare = care({
      id: 'care-ph-fev',
      careDate: '2026-02-06',
      label: 'Pharmacie du Parc',
      category: 'pharmacie',
      amountPaidCents: 1850,
      status: 'cpam_vire',
    });
    const otherBenefCare = care({
      id: 'care-ph-beta',
      beneficiaryId: 'ben-beta',
      careDate: '2026-02-06',
      label: 'Pharmacie du Parc',
      category: 'pharmacie',
    });
    const otherDayCare = care({
      id: 'care-ph-mars',
      careDate: '2026-03-06',
      label: 'Pharmacie du Parc',
      category: 'pharmacie',
    });
    const deferred = line({
      id: 'r-def-1',
      date: '2026-02-06',
      paymentDate: '2026-11-04',
      amountCents: -100,
      natureCode: 'FRT',
      role: 'retenue_prelevee',
      label: 'franchise différée · PHARMACIE (FRT)',
      operationNumber: '2614464117',
      reference: '8954-2630810000001',
    });
    const existingCpam: CpamReimbursement = {
      id: 'cpam-fev',
      careExpenseId: 'care-ph-fev',
      amountCents: 1200,
      status: 'recu',
    };

    const result = matchRetenueToCares({
      line: deferred,
      cares: [oldPharmacyCare, otherBenefCare, otherDayCare],
      allLines: [deferred],
      cpamReimbursements: [existingCpam],
      beneficiaryId: 'ben-alpha',
      beneficiaryName: 'Alpha',
    });

    assert.ok(result);
    assert.equal(result?.kind, 'differee');
    assert.equal(result?.status, 'unique');
    assert.deepEqual(
      result?.matches.map((c) => c.id),
      ['care-ph-fev'],
    );
    assert.equal(result?.keys.actDate, '2026-02-06');
    assert.equal(result?.keys.nature, 'PHARMACIE');
    assert.equal(result?.keys.beneficiaryName, 'Alpha');
    assert.equal(result?.keys.amountCents, -100);
    assert.equal(result?.keys.operationNumber, '2614464117');
    assert.equal(result?.keys.reference, undefined);
    assert.doesNotMatch(result?.explanation ?? '', /%|probab|score|confiance/i);
  });

  it('règle 2 · plusieurs soins possibles le même jour : les montre tous et dit que le relevé ne les départage pas', () => {
    const careA = care({
      id: 'care-a',
      careDate: '2026-05-10',
      label: 'Pharmacie Nord',
      category: 'pharmacie',
      amountPaidCents: 1200,
    });
    const careB = care({
      id: 'care-b',
      careDate: '2026-05-10',
      label: 'Pharmacie Sud',
      category: 'pharmacie',
      amountPaidCents: 2400,
    });
    const deferred = line({
      id: 'r-amb',
      date: '2026-05-10',
      amountCents: -100,
      natureCode: 'FRT',
      role: 'retenue_prelevee',
      label: 'franchise différée · PHARMACIE (FRT)',
      operationNumber: '2614464999',
    });

    const result = matchRetenueToCares({
      line: deferred,
      cares: [careA, careB],
      allLines: [deferred],
      cpamReimbursements: [],
      beneficiaryId: 'ben-alpha',
      beneficiaryName: 'Alpha',
    });
    assert.equal(result?.status, 'ambiguous');
    assert.deepEqual(
      result?.matches.map((c) => c.id),
      ['care-a', 'care-b'],
    );
    assert.match(result?.explanation ?? '', /ne les départage pas/i);
    assert.doesNotMatch(result?.explanation ?? '', /%|probab|score/i);
  });

  it('règle 2 · aucun soin trouvé : le dit clairement (acte d’origine non encore importé)', () => {
    const deferred = line({
      id: 'r-none',
      date: '2026-01-15',
      amountCents: -200,
      natureCode: 'PFT',
      role: 'retenue_prelevee',
      label: 'participation forfaitaire différée · C GENERALISTE (PFT)',
      operationNumber: '2611112222',
    });

    const result = matchRetenueToCares({
      line: deferred,
      cares: [
        care({
          id: 'care-ph',
          careDate: '2026-01-15',
          label: 'Pharmacie',
          category: 'pharmacie',
        }),
      ],
      allLines: [deferred],
      cpamReimbursements: [],
      beneficiaryId: 'ben-alpha',
    });
    assert.equal(result?.status, 'none');
    assert.equal(result?.matches.length, 0);
    assert.match(result?.explanation ?? '', /aucun soin/i);
    assert.match(result?.explanation ?? '', /pas encore import/i);
  });

  it('reconnaît toutes les natures écrites : PHARMACIE 15% (affinage PH2), G, C GENERALISTE, ACTE D IMAGERIE, CONSULTATION SPE., C. SPECIFIQUE', () => {
    const ph65 = care({
      id: 'c-ph65',
      careDate: '2026-06-01',
      label: 'Pharmacie ordonnance 65%',
      category: 'pharmacie',
    });
    const ph15 = care({
      id: 'c-ph15',
      careDate: '2026-06-01',
      label: 'Pharmacie boîte',
      category: 'pharmacie',
    });
    const ph15Act = line({
      id: 'act-ph2',
      date: '2026-06-01',
      natureCode: 'PH2',
      ratePercent: 15,
      amountCents: 300,
      careExpenseId: 'c-ph15',
      validationStatus: 'classee',
    });
    const rPh15 = matchRetenueToCares({
      line: line({
        id: 'r-ph15',
        date: '2026-06-01',
        amountCents: -100,
        natureCode: 'FRT',
        role: 'retenue_prelevee',
        label: 'franchise différée · PHARMACIE 15% (FRT)',
        operationNumber: '2600000001',
      }),
      cares: [ph65, ph15],
      allLines: [ph15Act],
      cpamReimbursements: [],
      beneficiaryId: 'ben-alpha',
    });
    assert.equal(rPh15?.status, 'unique');
    assert.deepEqual(
      rPh15?.matches.map((c) => c.id),
      ['c-ph15'],
    );
    assert.equal(extractRetenueNature({ label: 'franchise différée · PHARMACIE 15% (FRT)' }), 'PHARMACIE 15%');

    const cGen = care({
      id: 'c-gen',
      careDate: '2026-06-02',
      label: 'Médecin traitant',
      category: 'generaliste',
    });
    const cImg = care({
      id: 'c-img',
      careDate: '2026-06-02',
      label: 'Échographie genou',
      category: 'imagerie',
    });
    const cSpe = care({
      id: 'c-spe',
      careDate: '2026-06-02',
      label: 'Ophtalmologue',
      category: 'specialiste',
    });
    const cApc = care({
      id: 'c-apc',
      careDate: '2026-06-02',
      label: 'Avis spécialiste',
      category: 'specialiste',
    });
    const apcAct = line({
      id: 'act-apc',
      date: '2026-06-02',
      natureCode: 'APC',
      amountCents: 3850,
      careExpenseId: 'c-apc',
      validationStatus: 'classee',
    });
    const allCares = [cGen, cImg, cSpe, cApc];

    const rG = matchRetenueToCares({
      line: line({
        id: 'r-g',
        date: '2026-06-02',
        amountCents: -200,
        natureCode: 'PFT',
        role: 'retenue_prelevee',
        label: 'participation forfaitaire différée · G (PFT)',
        operationNumber: '2600000002',
      }),
      cares: allCares,
      allLines: [apcAct],
      cpamReimbursements: [],
      beneficiaryId: 'ben-alpha',
    });
    assert.deepEqual(rG?.matches.map((c) => c.id), ['c-gen']);

    const rImg = matchRetenueToCares({
      line: line({
        id: 'r-img',
        date: '2026-06-02',
        amountCents: -200,
        natureCode: 'PFT',
        role: 'retenue_prelevee',
        label: 'participation forfaitaire différée · ACTE D IMAGERIE (PFT)',
        operationNumber: '2600000003',
      }),
      cares: allCares,
      allLines: [apcAct],
      cpamReimbursements: [],
      beneficiaryId: 'ben-alpha',
    });
    assert.deepEqual(rImg?.matches.map((c) => c.id), ['c-img']);

    const rSpe = matchRetenueToCares({
      line: line({
        id: 'r-spe',
        date: '2026-06-02',
        amountCents: -200,
        natureCode: 'PFT',
        role: 'retenue_prelevee',
        label: 'participation forfaitaire différée · CONSULTATION SPE. (PFT)',
        operationNumber: '2600000004',
      }),
      cares: allCares,
      allLines: [apcAct],
      cpamReimbursements: [],
      beneficiaryId: 'ben-alpha',
    });
    assert.equal(rSpe?.status, 'ambiguous');
    assert.deepEqual(rSpe?.matches.map((c) => c.id), ['c-spe', 'c-apc']);

    const rApc = matchRetenueToCares({
      line: line({
        id: 'r-apc',
        date: '2026-06-02',
        amountCents: -200,
        natureCode: 'PFT',
        role: 'retenue_prelevee',
        label: 'participation forfaitaire différée · C. SPECIFIQUE (PFT)',
        operationNumber: '2600000005',
      }),
      cares: allCares,
      allLines: [apcAct],
      cpamReimbursements: [],
      beneficiaryId: 'ben-alpha',
    });
    assert.equal(rApc?.status, 'unique');
    assert.deepEqual(rApc?.matches.map((c) => c.id), ['c-apc']);
  });

  it('architecture · reste un module métier pur sans import ocr/import/app/components/state', () => {
    const source = readFileSync(
      join(dirname(fileURLToPath(import.meta.url)), 'cpamRetenueMatching.ts'),
      'utf8',
    );
    assert.doesNotMatch(
      source,
      /from ['"]@\/(?:ocr|import|app|components|state)\//,
    );
  });
});
