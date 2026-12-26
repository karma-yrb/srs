import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';
import {
  classifyLineQueuePriority,
  queuePriorityBadge,
  queuePriorityHeaderHint,
  sortLinesByQueuePriority,
  type QueuePriorityContext,
} from './queuePriority';
import { minimizeValidatedLine } from './validatePaymentCare';
import type { ExtractedLine } from '@/types/preuve';
import type { CareExpense, CpamReimbursement } from '@/types/remboursement';

function line(
  partial: Partial<ExtractedLine> & Pick<ExtractedLine, 'id'>,
): ExtractedLine {
  return {
    batchId: 'batch-1',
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

describe('queuePriority · tri par priorité (1 → 4)', () => {
  it('place une ligne sans date en dernier et ordonne les 4 priorités (y compris retenue immédiate à date reprise)', () => {
    const cares: CareExpense[] = [
      care({
        id: 'care-ph-fev',
        careDate: '2026-02-06',
        label: 'Pharmacie du Parc',
        category: 'pharmacie',
        amountPaidCents: 1850,
        status: 'cpam_vire',
      }),
      care({
        id: 'care-gen-avr',
        careDate: '2026-04-12',
        label: 'Consultation généraliste',
        category: 'generaliste',
        amountPaidCents: 3000,
        status: 'cpam_annonce',
      }),
      care({
        id: 'care-ph-mars-proche',
        careDate: '2026-03-19',
        label: 'Pharmacie des Lilas',
        category: 'pharmacie',
        amountPaidCents: 2200,
        status: 'paye',
      }),
      care({
        id: 'care-ph-mai-a',
        careDate: '2026-05-10',
        label: 'Pharmacie Nord',
        category: 'pharmacie',
        amountPaidCents: 1200,
        status: 'paye',
      }),
      care({
        id: 'care-ph-mai-b',
        careDate: '2026-05-10',
        label: 'Pharmacie Sud',
        category: 'pharmacie',
        amountPaidCents: 2400,
        status: 'paye',
      }),
    ];

    const cpamReimbursements: CpamReimbursement[] = [
      {
        id: 'cpam-fev',
        careExpenseId: 'care-ph-fev',
        amountCents: 1200,
        reference: '0010-2603710000101',
        status: 'recu',
      },
      {
        id: 'cpam-avr',
        careExpenseId: 'care-gen-avr',
        amountCents: 2100,
        reference: '0051-2610210000202',
        status: 'attendu',
      },
    ];

    const linkedSameRefAct = line({
      id: 'act-linked-avr',
      date: '2026-04-12',
      amountCents: 2100,
      label: 'Consultation généraliste (G)',
      natureCode: 'G',
      reference: '0051-2610210000202',
      role: 'versement_assure',
      careExpenseId: 'care-gen-avr',
      validationStatus: 'classee',
    });

    // Ordre brut du lot : ligne sans date en 1er (qui bloquait avant).
    const lMissingDate = line({
      id: 'l-missing-date',
      date: undefined,
      amountCents: -200,
      label: 'participation forfaitaire différée (PFT)',
      natureCode: 'PFT',
      role: 'retenue_prelevee',
      operationNumber: '2699990001',
      rawText: 'TEXTE SOURCE TEMPORAIRE',
    });
    const lNoCare = line({
      id: 'l-no-care',
      date: '2026-01-15',
      amountCents: -200,
      label: 'participation forfaitaire différée · C GENERALISTE (PFT)',
      natureCode: 'PFT',
      role: 'retenue_prelevee',
      operationNumber: '2614464333',
    });
    const lMultiple = line({
      id: 'l-multiple',
      date: '2026-05-10',
      amountCents: -100,
      label: 'franchise différée · PHARMACIE (FRT)',
      natureCode: 'FRT',
      role: 'retenue_prelevee',
      operationNumber: '2614464999',
    });
    const lNearCertain = line({
      id: 'l-near-certain',
      date: '2026-03-20',
      paidCents: 2200,
      amountCents: 1430,
      label: 'Pharmacie (PH7)',
      natureCode: 'PH7',
      reference: '0010-2607910000303',
      role: 'versement_assure',
    });
    const lImmediateRetenueNoDate = line({
      id: 'l-imm-retenue-no-date',
      date: undefined,
      amountCents: -200,
      label: 'Participation forfaitaire (PFH)',
      natureCode: 'PFH',
      reference: '0051-2610210000202',
      role: 'retenue_prelevee',
    });
    const lUniqueDeferred = line({
      id: 'l-unique-deferred',
      date: '2026-02-06',
      amountCents: -100,
      label: 'franchise différée · PHARMACIE (FRT)',
      natureCode: 'FRT',
      role: 'retenue_prelevee',
      operationNumber: '2614464117',
    });

    const pending = [
      lMissingDate,
      lNoCare,
      lMultiple,
      lNearCertain,
      lImmediateRetenueNoDate,
      lUniqueDeferred,
    ];
    const context: QueuePriorityContext = {
      cares,
      allLines: [linkedSameRefAct, ...pending],
      cpamReimbursements,
      beneficiaryId: 'ben-alpha',
    };

    const sorted = sortLinesByQueuePriority(pending, context);
    assert.deepEqual(
      sorted.map((item) => item.id),
      [
        'l-unique-deferred', // Priorité 1 (date propre, 1 soin trouvé)
        'l-imm-retenue-no-date', // Priorité 1 (retenue immédiate sans date propre, date & soin repris de la même réf)
        'l-near-certain', // Priorité 2 (suggestion presque certaine : 1 seul soin, date ±1 j + nature + montant)
        'l-multiple', // Priorité 3 (2 pharmacies le même jour)
        'l-no-care', // Priorité 4 (aucun soin trouvé)
        'l-missing-date', // Priorité 4 (date manquante, tout en dernier)
      ],
    );

    assert.equal(classifyLineQueuePriority(lUniqueDeferred, context).tier, 1);
    assert.equal(
      classifyLineQueuePriority(lImmediateRetenueNoDate, context).tier,
      1,
    );
    assert.equal(
      classifyLineQueuePriority(lImmediateRetenueNoDate, context).resolvedDate,
      '2026-04-12',
    );
    assert.equal(classifyLineQueuePriority(lNearCertain, context).tier, 2);
    assert.equal(classifyLineQueuePriority(lMultiple, context).tier, 3);
    assert.equal(classifyLineQueuePriority(lNoCare, context).tier, 4);
    assert.equal(classifyLineQueuePriority(lMissingDate, context).tier, 4);

    // Aucun lien automatique et champs métier conservés intacts.
    for (const item of sorted) {
      assert.equal(item.careExpenseId, undefined);
    }
    assert.equal(lNearCertain.label, 'Pharmacie (PH7)');
    assert.equal(lNearCertain.reference, '0010-2607910000303');
    assert.equal(lNearCertain.natureCode, 'PH7');

    // Après validation, le texte source n’est pas conservé.
    const minimized = minimizeValidatedLine(lMissingDate, {
      date: '2026-06-01',
    });
    assert.equal(minimized.rawText, undefined);
    assert.equal(minimized.natureCode, 'PFT');
    assert.equal(minimized.label, 'participation forfaitaire différée (PFT)');
  });

  it('priorité 1 · retenue immédiate sans date dont l’acte frère est dans le même lot non encore rattaché', () => {
    const careGen = care({
      id: 'care-g',
      careDate: '2026-04-12',
      label: 'Consultation généraliste',
      category: 'generaliste',
      amountPaidCents: 3000,
    });
    const act = line({
      id: 'act-g',
      date: '2026-04-12',
      amountCents: 2100,
      label: 'Consultation généraliste (G)',
      natureCode: 'G',
      reference: '0051-2610210000999',
      role: 'versement_assure',
    });
    const pfh = line({
      id: 'ret-pfh',
      date: undefined,
      amountCents: -200,
      label: 'Participation forfaitaire (PFH)',
      natureCode: 'PFH',
      reference: '0051-2610210000999',
      role: 'retenue_prelevee',
    });
    const noDateOther = line({
      id: 'other-no-date',
      date: undefined,
      amountCents: 1500,
      label: 'Acte sans date',
      natureCode: 'CS',
    });

    const context: QueuePriorityContext = {
      cares: [careGen],
      allLines: [noDateOther, pfh, act],
      beneficiaryId: 'ben-alpha',
    };

    const sorted = sortLinesByQueuePriority([noDateOther, pfh, act], context);
    // Acte (tier 1, date propre) puis retenue immédiate (tier 1, date reprise de la même réf), puis ligne sans date (tier 4).
    assert.deepEqual(
      sorted.map((item) => item.id),
      ['act-g', 'ret-pfh', 'other-no-date'],
    );
    assert.equal(classifyLineQueuePriority(act, context).tier, 1);
    assert.equal(classifyLineQueuePriority(pfh, context).tier, 1);
    assert.equal(classifyLineQueuePriority(noDateOther, context).tier, 4);
  });

  it('respecte la séparation par bénéficiaire', () => {
    const careBeta = care({
      id: 'care-beta',
      beneficiaryId: 'ben-beta',
      careDate: '2026-02-06',
      label: 'Pharmacie du Parc',
      category: 'pharmacie',
    });
    const lineAlpha = line({
      id: 'line-alpha',
      beneficiaryId: 'ben-alpha',
      date: '2026-02-06',
      amountCents: 1200,
      label: 'Pharmacie (PH7)',
      natureCode: 'PH7',
    });

    const result = classifyLineQueuePriority(lineAlpha, {
      cares: [careBeta],
      allLines: [lineAlpha],
      beneficiaryId: 'ben-alpha',
    });
    assert.equal(result.tier, 4);
    assert.equal(result.reason, 'no_match');
  });

  it('ne promeut pas en priorité 2 une suggestion faible sans clé suffisante', () => {
    const unrelatedCare = care({
      id: 'care-other',
      careDate: '2026-04-01',
      label: 'Soin divers',
      category: 'autre',
      amountPaidCents: 4200,
    });
    const distantLine = line({
      id: 'line-distant',
      date: '2026-04-10',
      amountCents: 1800,
      label: 'Acte divers',
      role: 'versement_assure',
    });

    const result = classifyLineQueuePriority(distantLine, {
      cares: [unrelatedCare],
      allLines: [distantLine],
      beneficiaryId: 'ben-alpha',
    });
    assert.equal(result.tier, 4);
    assert.equal(result.reason, 'no_match');
  });

  it('classe les virements bancaires (1 piste forte → niveau 2, sans date → niveau 4)', () => {
    const careA = care({
      id: 'care-a',
      careDate: '2026-03-01',
      label: 'Consultation généraliste',
      category: 'generaliste',
      amountPaidCents: 3000,
      status: 'cpam_annonce',
    });
    const cpamA: CpamReimbursement = {
      id: 'cpam-a',
      careExpenseId: 'care-a',
      amountCents: 2100,
      paymentDate: '2026-03-05',
      status: 'attendu',
    };
    const transferMatch = line({
      id: 'vir-match',
      proofType: 'virement_banque',
      date: '2026-03-07',
      amountCents: 2100,
      label: 'Virement CPAM',
      bankSource: 'cpam',
    });
    const transferNoDate = line({
      id: 'vir-nodate',
      proofType: 'virement_banque',
      date: undefined,
      amountCents: 2100,
      label: 'Virement CPAM sans date',
      bankSource: 'cpam',
    });
    const transferUnmatched = line({
      id: 'vir-unmatched',
      proofType: 'virement_banque',
      date: '2026-03-07',
      amountCents: 9999,
      label: 'Virement CPAM inconnu',
      bankSource: 'cpam',
    });

    const context: QueuePriorityContext = {
      cares: [careA],
      allLines: [transferNoDate, transferUnmatched, transferMatch],
      cpamReimbursements: [cpamA],
      beneficiaryId: 'ben-alpha',
    };

    const sorted = sortLinesByQueuePriority(
      [transferNoDate, transferUnmatched, transferMatch],
      context,
    );
    assert.deepEqual(
      sorted.map((item) => item.id),
      ['vir-match', 'vir-unmatched', 'vir-nodate'],
    );
    assert.equal(classifyLineQueuePriority(transferMatch, context).tier, 2);
    assert.equal(classifyLineQueuePriority(transferUnmatched, context).tier, 4);
    assert.equal(classifyLineQueuePriority(transferNoDate, context).tier, 4);
  });

  it('fournit des libellés et badges cohérents pour les 4 niveaux', () => {
    const p1 = classifyLineQueuePriority(
      line({
        id: 'x1',
        date: '2026-04-12',
        natureCode: 'G',
        label: 'Généraliste',
      }),
      {
        cares: [
          care({
            id: 'c1',
            careDate: '2026-04-12',
            label: 'Consultation généraliste',
            category: 'generaliste',
          }),
        ],
        allLines: [],
        beneficiaryId: 'ben-alpha',
      },
    );
    assert.equal(queuePriorityBadge(p1).tone, 'success');
    assert.match(queuePriorityBadge(p1).label, /^1 ·/);
    assert.match(queuePriorityHeaderHint(p1), /Priorité 1\/4/);

    const p4 = classifyLineQueuePriority(
      line({ id: 'x4', date: undefined, label: 'Sans date' }),
      { cares: [], allLines: [], beneficiaryId: 'ben-alpha' },
    );
    assert.equal(queuePriorityBadge(p4).tone, 'warning');
    assert.match(queuePriorityBadge(p4).label, /^4 · Date manquante/);
    assert.match(queuePriorityHeaderHint(p4), /Priorité 4\/4/);
  });

  it('architecture · reste un module métier pur sans import ocr/import/app/components/state', () => {
    const source = readFileSync(
      join(dirname(fileURLToPath(import.meta.url)), 'queuePriority.ts'),
      'utf8',
    );
    assert.doesNotMatch(
      source,
      /from ['"]@\/(?:ocr|import|app|components|state)\//,
    );
  });
});
