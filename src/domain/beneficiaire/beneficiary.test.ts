import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  extractCpamPourPrenom,
  matchesCpamPourPrenom,
  rowMatchesActiveBeneficiary,
  textMentionsBeneficiary,
} from '@/domain/beneficiaire/beneficiary';
import type { CareBeneficiary } from '@/types/remboursement';

const camille: CareBeneficiary = {
  id: 'ben-1',
  firstName: 'Camille',
  lastName: 'Dupont',
};
const yannick: CareBeneficiary = {
  id: 'ben-2',
  firstName: 'Yannick',
  lastName: 'Martin',
};

describe('extractCpamPourPrenom', () => {
  it('lit le prénom ameli', () => {
    assert.equal(
      extractCpamPourPrenom('pour CAMILLE né(e) le 01/01/1990'),
      'CAMILLE',
    );
    assert.equal(
      extractCpamPourPrenom('Pour Yannick né le 22/09/1980'),
      'Yannick',
    );
  });

  it('ignore pour information', () => {
    assert.equal(
      extractCpamPourPrenom('Document pour information — télétransmis'),
      undefined,
    );
  });

  it('ignore franchise différée « PHARMACIE pour … né(e) le »', () => {
    assert.equal(
      extractCpamPourPrenom(
        '24/09/2026 PHARMACIE pour ALPHA né(e) le 01/01/90 (2614464117) -1,00',
      ),
      undefined,
    );
  });
});

describe('matchesCpamPourPrenom', () => {
  it('compare sans casse ni accents', () => {
    assert.equal(matchesCpamPourPrenom('CAMILLE', 'Camille'), true);
    assert.equal(matchesCpamPourPrenom('Yannick', 'Camille'), false);
  });
});

describe('rowMatchesActiveBeneficiary', () => {
  it('garde si aucun profil cité', () => {
    assert.equal(
      rowMatchesActiveBeneficiary('PHARMACIE 12,00', camille, [
        camille,
        yannick,
      ]),
      true,
    );
  });

  it('filtre si un autre profil est cité', () => {
    assert.equal(
      textMentionsBeneficiary('pour Yannick Martin', yannick),
      true,
    );
    assert.equal(
      rowMatchesActiveBeneficiary('Bénéficiaire Yannick Martin', camille, [
        camille,
        yannick,
      ]),
      false,
    );
  });
});
