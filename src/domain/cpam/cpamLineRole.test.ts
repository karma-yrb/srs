import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  isCpamDestinatairePayment,
  isCpamInformationLine,
  isCpamInsuredLotLine,
} from '@/domain/cpam/cpamLineRole';
import type { ExtractedLine } from '@/types/preuve';

function line(
  partial: Partial<ExtractedLine> & { id: string },
): ExtractedLine {
  return {
    batchId: 'batch-1',
    proofType: 'releve_cpam',
    confidence: 0.9,
    ocrSource: 'pdf',
    validationStatus: 'a_valider',
    ...partial,
  };
}

describe('cpamLineRole', () => {
  it('classe une ligne pour information hors remboursement reçu', () => {
    const info = line({
      id: 'ph',
      section: 'pour_information',
      role: 'acte_information',
      amountCents: 829,
    });
    assert.equal(isCpamInformationLine(info), true);
    assert.equal(isCpamInsuredLotLine(info), false);
  });

  it('garde un versement à l’assuré dans le lot', () => {
    const pss = line({
      id: 'pss',
      section: 'remboursements',
      role: 'versement_assure',
      amountCents: 3000,
    });
    assert.equal(isCpamInformationLine(pss), false);
    assert.equal(isCpamInsuredLotLine(pss), true);
  });

  it('reconnaît une franchise à retenir sans rôle déjà posé', () => {
    const frt = line({
      id: 'frt',
      label: 'franchise à retenir (FRT)',
      natureCode: 'FRT',
      amountCents: -100,
    });
    assert.equal(isCpamInformationLine(frt), true);
    assert.equal(isCpamInsuredLotLine(frt), false);
  });

  it('repère un réglé au destinataire', () => {
    assert.equal(
      isCpamDestinatairePayment({
        proofType: 'releve_cpam',
        label: 'réglé le 04/11/2026 au destinataire PHARMACIE : 26,69 euro(s)',
      }),
      true,
    );
  });
});
