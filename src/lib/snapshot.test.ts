import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, it } from 'node:test';
import { minimizeValidatedLine } from '@/domain/preuves/validatePaymentCare';
import { parseCpamReleveForImport } from '@/ocr/parseCpamReleve';
import type { ExtractedLine, ProofBatch } from '@/types/preuve';
import {
  SNAPSHOT_STORAGE_KEY,
  buildSnapshot,
  isAppSnapshot,
  loadLocalSnapshot,
} from './snapshot';

const fixtureDir = join(
  dirname(fileURLToPath(import.meta.url)),
  '../ocr/__fixtures__',
);

type MemoryStorage = {
  store: Map<string, string>;
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
  clear: () => void;
  key: (index: number) => string | null;
  length: number;
};

function installMemoryStorage(): MemoryStorage {
  const store = new Map<string, string>();
  const memory: MemoryStorage = {
    store,
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => {
      store.set(key, String(value));
    },
    removeItem: (key) => {
      store.delete(key);
    },
    clear: () => {
      store.clear();
    },
    key: (index) => [...store.keys()][index] ?? null,
    get length() {
      return store.size;
    },
  };
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: memory,
  });
  return memory;
}

afterEach(() => {
  try {
    globalThis.localStorage?.removeItem(SNAPSHOT_STORAGE_KEY);
  } catch {
    // jsdom / node sans storage
  }
});

function legacySnapshot() {
  return {
    schemaVersion: 1 as const,
    beneficiaries: [{ id: 'ben-1', firstName: 'Alpha', lastName: 'Test' }],
    activeBeneficiaryId: 'ben-1',
    careExpenses: [
      {
        id: 'care-1',
        beneficiaryId: 'ben-1',
        label: 'Téléséance',
        careDate: '2026-10-20',
        amountPaidCents: 5000,
        status: 'cpam_annonce' as const,
      },
    ],
    cpamReimbursements: [
      {
        id: 'cpam-1',
        careExpenseId: 'care-1',
        amountCents: 900,
        paymentDate: '2026-11-04',
        status: 'attendu' as const,
        reference: '0034-2630355019902',
      },
    ],
    mutualReimbursements: [],
    bankTransfers: [],
    batches: [
      {
        id: 'batch-old',
        proofType: 'releve_cpam' as const,
        createdAt: '2026-11-05T10:00:00.000Z',
      },
    ],
    lines: [
      {
        id: 'line-old',
        batchId: 'batch-old',
        proofType: 'releve_cpam' as const,
        date: '2026-10-20',
        amountCents: 3000,
        label: 'TELESEANCE (PSS)',
        reference: '0034-2630355019902',
        natureCode: 'PSS',
        beneficiaryId: 'ben-1',
        confidence: 0.95,
        validationStatus: 'validee' as const,
        ocrSource: 'pdf' as const,
      },
    ],
    updatedAt: '2026-11-05T10:00:00.000Z',
  };
}

describe('snapshot schemaVersion 1', () => {
  it('charge un ancien snapshot sans champs de lot Ameli', () => {
    const memory = installMemoryStorage();
    const legacy = legacySnapshot();
    memory.setItem(SNAPSHOT_STORAGE_KEY, JSON.stringify(legacy));

    assert.equal(isAppSnapshot(legacy), true);
    const loaded = loadLocalSnapshot();
    assert.ok(loaded);
    assert.equal(loaded?.schemaVersion, 1);
    assert.equal(loaded?.careExpenses[0]?.amountPaidCents, 5000);
    assert.equal(loaded?.cpamReimbursements[0]?.amountCents, 900);
    assert.equal(loaded?.cpamReimbursements[0]?.paymentDate, '2026-11-04');
    assert.equal(loaded?.lines[0]?.amountCents, 3000);
    assert.equal(loaded?.lines[0]?.paidCents, undefined);
    assert.equal(loaded?.lines[0]?.paymentDate, undefined);
    assert.equal(loaded?.lines[0]?.paymentTotalCents, undefined);
    assert.equal(loaded?.batches[0]?.paymentTotals, undefined);
    assert.equal(loaded?.careExpenses[0]?.cpamNotDue, undefined);
    assert.equal(loaded?.careExpenses[0]?.mutualNotDue, undefined);
  });

  it('conserve cpamNotDue au chargement d’un snapshot', () => {
    const memory = installMemoryStorage();
    const snap = {
      ...legacySnapshot(),
      careExpenses: [
        {
          ...legacySnapshot().careExpenses[0],
          cpamNotDue: true,
          mutualNotDue: true,
        },
      ],
    };
    memory.setItem(SNAPSHOT_STORAGE_KEY, JSON.stringify(snap));
    assert.equal(isAppSnapshot(snap), true);
    const loaded = loadLocalSnapshot();
    assert.equal(loaded?.careExpenses[0]?.cpamNotDue, true);
    assert.equal(loaded?.careExpenses[0]?.mutualNotDue, true);
  });

  it('enregistre la fixture novembre : totaux 9,00 € et 27,00 € après validation', () => {
    const text = readFileSync(
      join(fixtureDir, 'releve-cpam-ameli-novembre-2026.txt'),
      'utf8',
    );
    const imported = parseCpamReleveForImport(text, {
      activeFirstName: 'Alpha',
    });

    assert.deepEqual(imported.paymentTotals, [
      { date: '2026-11-04', amountCents: 900 },
      { date: '2026-11-16', amountCents: 2700 },
    ]);

    const batch: ProofBatch = {
      id: 'batch-nov',
      proofType: 'releve_cpam',
      createdAt: '2026-11-20T08:00:00.000Z',
      sourceKind: 'pdf',
      paymentTotals: imported.paymentTotals,
    };

    const pending: ExtractedLine[] = imported.rows.map((row, index) => ({
      id: `line-${index}`,
      batchId: batch.id,
      proofType: 'releve_cpam',
      date: row.date,
      amountCents: row.amountCents,
      label: row.label,
      reference: row.reference,
      natureCode: row.natureCode,
      beneficiaryId: 'ben-1',
      rawText: 'texte source temporaire',
      confidence: row.confidence,
      validationStatus: 'a_valider',
      ocrSource: 'pdf',
      paidCents: row.paidCents,
      baseCents: row.baseCents,
      ratePercent: row.ratePercent,
      section: row.section,
      role: row.role,
      paymentDate: row.paymentDate,
      paymentTotalCents: row.paymentTotalCents,
      operationNumber: row.operationNumber,
    }));

    const validated = pending.map((line) =>
      minimizeValidatedLine(line, {
        date: line.date,
        amountCents: line.amountCents,
        label: line.label,
        reference: line.reference,
      }),
    );

    const snapshot = buildSnapshot({
      beneficiaries: [{ id: 'ben-1', firstName: 'Alpha', lastName: 'Test' }],
      activeBeneficiaryId: 'ben-1',
      careExpenses: [],
      cpamReimbursements: [
        {
          id: 'cpam-saisi',
          careExpenseId: 'care-existant',
          amountCents: 900,
          paymentDate: '2026-11-04',
          status: 'attendu',
        },
      ],
      mutualReimbursements: [],
      bankTransfers: [],
      batches: [batch],
      lines: validated,
    });

    const memory = installMemoryStorage();
    memory.setItem(SNAPSHOT_STORAGE_KEY, JSON.stringify(snapshot));
    const loaded = loadLocalSnapshot();
    assert.ok(loaded);
    assert.equal(loaded?.schemaVersion, 1);

    assert.deepEqual(loaded?.batches[0]?.paymentTotals, [
      { date: '2026-11-04', amountCents: 900 },
      { date: '2026-11-16', amountCents: 2700 },
    ]);

    const totalsFromLines = [
      ...new Set(
        (loaded?.lines ?? [])
          .map((line) => line.paymentTotalCents)
          .filter((value): value is number => value != null),
      ),
    ].sort((a, b) => a - b);
    assert.deepEqual(totalsFromLines, [900, 2700]);

    const teleséance = loaded?.lines.find((line) => line.natureCode === 'PSS');
    assert.ok(teleséance);
    assert.equal(teleséance?.amountCents, 3000);
    assert.equal(teleséance?.paidCents, 5000);
    assert.equal(teleséance?.baseCents, 5000);
    assert.equal(teleséance?.ratePercent, 60);
    assert.equal(teleséance?.section, 'remboursements');
    assert.equal(teleséance?.role, 'versement_assure');
    assert.equal(teleséance?.paymentDate, '2026-11-04');
    assert.equal(teleséance?.paymentTotalCents, 900);
    assert.equal(teleséance?.rawText, undefined);
    assert.equal(teleséance?.validationStatus, 'a_classer');

    const seance = loaded?.lines.find((line) => line.natureCode === 'APS');
    assert.equal(seance?.amountCents, 3000);
    assert.equal(seance?.paymentDate, '2026-11-16');
    assert.equal(seance?.paymentTotalCents, 2700);

    const pharmacieInfo = loaded?.lines.find(
      (line) =>
        line.natureCode === 'PH7' &&
        line.date === '2026-11-01' &&
        line.amountCents === 829,
    );
    assert.equal(pharmacieInfo?.section, 'pour_information');
    assert.equal(pharmacieInfo?.role, 'acte_information');
    assert.equal(pharmacieInfo?.paidCents, 1276);
    assert.equal(pharmacieInfo?.operationNumber, undefined);

    const franchiseDifferee = loaded?.lines.find(
      (line) =>
        line.role === 'retenue_prelevee' &&
        line.date === '2026-09-24' &&
        line.amountCents === -100,
    );
    assert.equal(franchiseDifferee?.operationNumber, '2614464117');
    assert.equal(franchiseDifferee?.rawText, undefined);

    assert.equal(
      loaded?.lines.some(
        (line) => line.amountCents === 900 || line.amountCents === 2700,
      ),
      false,
      'les totaux restent hors des montants de ligne',
    );
    assert.equal(
      loaded?.cpamReimbursements[0]?.amountCents,
      900,
      'un montant CPAM déjà saisi n’est pas réécrit',
    );
  });

  it('ne réécrit pas au chargement un montant CPAM déjà écrasé à 2,32 €', () => {
    const amounts = [829, 729, -1100, 383, 66, -100, 390, 40, 232];
    const snapshot = {
      schemaVersion: 1 as const,
      beneficiaries: [{ id: 'ben-1', firstName: 'Alpha', lastName: 'Test' }],
      activeBeneficiaryId: 'ben-1',
      careExpenses: [
        {
          id: 'care-pharma',
          beneficiaryId: 'ben-1',
          label: 'Pharmacie',
          careDate: '2026-11-01',
          amountPaidCents: 0,
          status: 'cpam_annonce' as const,
        },
      ],
      cpamReimbursements: [
        {
          id: 'cpam-ecrase',
          careExpenseId: 'care-pharma',
          amountCents: 232,
          status: 'attendu' as const,
          reference: '0010-2630710000373',
        },
      ],
      mutualReimbursements: [],
      bankTransfers: [],
      batches: [
        {
          id: 'batch-pharma',
          proofType: 'releve_cpam' as const,
          createdAt: '2026-11-20T08:00:00.000Z',
        },
      ],
      lines: amounts.map((amountCents, index) => ({
        id: `line-ph-${index}`,
        batchId: 'batch-pharma',
        proofType: 'releve_cpam' as const,
        date: '2026-11-01',
        amountCents,
        label: `ligne ${index}`,
        reference: '0010-2630710000373',
        beneficiaryId: 'ben-1',
        confidence: 0.9,
        validationStatus: 'classee' as const,
        careExpenseId: 'care-pharma',
        ocrSource: 'pdf' as const,
      })),
      updatedAt: '2026-11-20T08:00:00.000Z',
    };
    const memory = installMemoryStorage();
    memory.setItem(SNAPSHOT_STORAGE_KEY, JSON.stringify(snapshot));
    const loaded = loadLocalSnapshot();
    assert.ok(loaded);
    assert.equal(loaded?.schemaVersion, 1);
    assert.equal(
      loaded?.cpamReimbursements[0]?.amountCents,
      232,
      'un montant déjà écrasé reste tant que l’utilisateur n’a pas revalidé',
    );
    assert.equal(loaded?.lines.length, 9);
  });

  it('ne reclasse pas une FRT encore à valider au chargement', () => {
    const snapshot = {
      schemaVersion: 1 as const,
      beneficiaries: [{ id: 'ben-1', firstName: 'Camille', lastName: 'Dupont' }],
      activeBeneficiaryId: 'ben-1',
      careExpenses: [],
      cpamReimbursements: [],
      mutualReimbursements: [],
      bankTransfers: [],
      batches: [
        {
          id: 'batch-old',
          proofType: 'releve_cpam' as const,
          createdAt: '2026-01-02T08:00:00.000Z',
        },
      ],
      lines: [
        {
          id: 'line-frt',
          batchId: 'batch-old',
          proofType: 'releve_cpam' as const,
          date: '2025-12-27',
          amountCents: -100,
          label: 'franchise à retenir (FRT)',
          reference: '0010-2536410005252',
          natureCode: 'FRT',
          beneficiaryId: 'ben-1',
          confidence: 0.9,
          validationStatus: 'a_valider' as const,
          ocrSource: 'pdf' as const,
          role: 'retenue_constatee' as const,
        },
      ],
      updatedAt: '2026-01-02T08:00:00.000Z',
    };
    const memory = installMemoryStorage();
    memory.setItem(SNAPSHOT_STORAGE_KEY, JSON.stringify(snapshot));
    const loaded = loadLocalSnapshot();
    assert.equal(loaded?.schemaVersion, 1);
    assert.equal(loaded?.lines[0]?.validationStatus, 'a_valider');
    assert.equal(loaded?.lines[0]?.amountCents, -100);
    assert.equal(loaded?.lines[0]?.role, 'retenue_constatee');
  });

  it('conserve les deux dates d’une ligne mutuelle, sans inventer la seconde sur un ancien import', () => {
    const snapshot = {
      schemaVersion: 1 as const,
      beneficiaries: [{ id: 'ben-1', firstName: 'Alpha', lastName: 'Test' }],
      activeBeneficiaryId: 'ben-1',
      careExpenses: [],
      cpamReimbursements: [],
      mutualReimbursements: [
        {
          id: 'mut-1',
          careExpenseId: 'care-1',
          insurerName: 'Consultation',
          amountCents: 1250,
          paymentDate: '2026-01-20',
          status: 'attendu' as const,
          reference: 'MUT-1',
        },
      ],
      bankTransfers: [],
      batches: [
        {
          id: 'batch-mut',
          proofType: 'releve_mutuelle' as const,
          createdAt: '2026-01-21T08:00:00.000Z',
        },
      ],
      lines: [
        {
          id: 'line-mut-new',
          batchId: 'batch-mut',
          proofType: 'releve_mutuelle' as const,
          date: '2026-01-15',
          paymentDate: '2026-01-20',
          amountCents: 1250,
          label: 'Consultation généraliste',
          reference: 'MUT-1',
          beneficiaryId: 'ben-1',
          confidence: 0.95,
          validationStatus: 'classee' as const,
          ocrSource: 'excel' as const,
        },
        {
          id: 'line-mut-old',
          batchId: 'batch-mut',
          proofType: 'releve_mutuelle' as const,
          date: '2026-02-03',
          amountCents: 840,
          label: 'Soins infirmiers',
          reference: 'MUT-2',
          beneficiaryId: 'ben-1',
          confidence: 0.9,
          validationStatus: 'classee' as const,
          ocrSource: 'excel' as const,
        },
      ],
      updatedAt: '2026-01-21T08:00:00.000Z',
    };
    const memory = installMemoryStorage();
    memory.setItem(SNAPSHOT_STORAGE_KEY, JSON.stringify(snapshot));
    const loaded = loadLocalSnapshot();
    assert.ok(loaded);
    const fresh = loaded?.lines.find((line) => line.id === 'line-mut-new');
    const legacy = loaded?.lines.find((line) => line.id === 'line-mut-old');
    assert.equal(fresh?.date, '2026-01-15');
    assert.equal(fresh?.paymentDate, '2026-01-20');
    assert.equal(legacy?.date, '2026-02-03');
    assert.equal(legacy?.paymentDate, undefined);
    assert.equal(loaded?.mutualReimbursements[0]?.paymentDate, '2026-01-20');
  });

  it('conserve le rôle d’un lot mutuelle éclaté', () => {
    const snapshot = {
      schemaVersion: 1 as const,
      beneficiaries: [{ id: 'ben-1', firstName: 'Alpha', lastName: 'Test' }],
      activeBeneficiaryId: 'ben-1',
      careExpenses: [],
      cpamReimbursements: [],
      mutualReimbursements: [],
      bankTransfers: [],
      batches: [
        {
          id: 'batch-mut',
          proofType: 'releve_mutuelle' as const,
          createdAt: '2026-03-21T08:00:00.000Z',
        },
      ],
      lines: [
        {
          id: 'lot-1',
          batchId: 'batch-mut',
          proofType: 'releve_mutuelle' as const,
          date: '2026-03-12',
          paymentDate: '2026-03-20',
          amountCents: 4900,
          label: 'Plusieurs soins',
          reference: 'LOT-FICTIF',
          beneficiaryId: 'ben-1',
          confidence: 0.95,
          validationStatus: 'classee' as const,
          ocrSource: 'excel' as const,
          mutualLotId: 'lot-1',
          mutualLotRole: 'parent' as const,
        },
      ],
      updatedAt: '2026-03-21T08:00:00.000Z',
    };
    const memory = installMemoryStorage();
    memory.setItem(SNAPSHOT_STORAGE_KEY, JSON.stringify(snapshot));
    const loaded = loadLocalSnapshot();
    assert.equal(loaded?.lines[0]?.mutualLotRole, 'parent');
    assert.equal(loaded?.lines[0]?.mutualLotId, 'lot-1');
  });
});
