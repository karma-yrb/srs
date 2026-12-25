import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  isAmeliPageChromeLine,
  prepareAmeliReleveText,
} from '@/domain/cpam/ameliReleveLayout';

describe('isAmeliPageChromeLine', () => {
  it('détecte en-têtes / pieds ameli', () => {
    assert.equal(isAmeliPageChromeLine('Page 2/2'), true);
    assert.equal(isAmeliPageChromeLine('1/2'), true);
    assert.equal(isAmeliPageChromeLine('NIR 1 80 09 22 123 456 78'), true);
    assert.equal(isAmeliPageChromeLine('assuré social ASSURE ALPHA'), true);
    assert.equal(
      isAmeliPageChromeLine(
        "Voici le détail des versements vous concernant pour la période du 01/11/2026 au 30/11/2026 .",
      ),
      true,
    );
    assert.equal(
      isAmeliPageChromeLine('Pour toute démarche, connectez-vous sur ameli.fr'),
      true,
    );
    assert.equal(isAmeliPageChromeLine("L'Assurance Maladie"), true);
    assert.equal(isAmeliPageChromeLine('M. YANNICK MARTIN'), true);
    assert.equal(isAmeliPageChromeLine('75001 PARIS'), true);
    assert.equal(
      isAmeliPageChromeLine('12 rue de la République'),
      true,
    );
  });

  it('ne traite pas le contenu métier comme chrome', () => {
    assert.equal(
      isAmeliPageChromeLine('pour YANNICK né(e) le 22/09/1980'),
      false,
    );
    assert.equal(isAmeliPageChromeLine('réf 0010 2601180088888'), false);
    assert.equal(
      isAmeliPageChromeLine(
        'réglé le 25/11/2026 au destinataire CABINET : 0,89 euro(s)',
      ),
      false,
    );
    assert.equal(
      isAmeliPageChromeLine(
        '19/11/2026 MAJO ACTE UNIQUE (MAU) 1,27 1,27 70 % 0,89',
      ),
      false,
    );
    assert.equal(isAmeliPageChromeLine('maladie'), false);
  });
});

describe('prepareAmeliReleveText', () => {
  it('coupe avant Voici le détail et retire le chrome multi-pages', () => {
    const raw = [
      "L'Assurance Maladie",
      'M. YANNICK MARTIN',
      'NIR 1 80 09 22 123 456 78',
      'Pour toute démarche sur ameli.fr',
      'Page 1/2',
      'Voici le détail des versements qui vous ont été faits',
      'dates nature des prestations montant versé',
      'pour YANNICK né(e) le 22/09/1980',
      'réf 0010 2601180088888',
      '19/11/2026 MAJO ACTE UNIQUE (MAU) 1,27 1,27 70 % 0,89',
      '\f',
      'Page 2/2',
      "L'Assurance Maladie",
      'M. YANNICK MARTIN',
      'Pour toute démarche',
      'dates nature des prestations montant versé',
      'réglé le 25/11/2026 au destinataire CABINET : 0,89 euro(s)',
    ].join('\n');

    const prepared = prepareAmeliReleveText(raw);
    assert.equal(/Assurance Maladie/i.test(prepared), false);
    assert.equal(/NIR/i.test(prepared), false);
    assert.equal(/Page 2/i.test(prepared), false);
    assert.equal(/Voici le détail/i.test(prepared), false);
    assert.match(prepared, /MAJO ACTE UNIQUE/);
    assert.match(prepared, /réglé le 25\/11\/2026/);
    // Flux continu : pas de rupture artificielle entre acte et règlement.
    const mauIdx = prepared.indexOf('MAJO ACTE UNIQUE');
    const regleIdx = prepared.indexOf('réglé le 25/11/2026');
    assert.ok(mauIdx >= 0 && regleIdx > mauIdx);
  });
});
