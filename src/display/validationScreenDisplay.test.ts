import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  firstSearchParamText,
  validationDateFieldLabel,
  validationScreenSubtitle,
  validationSourceLabel,
} from './validationScreenDisplay';

describe('validationScreenDisplay', () => {
  it('garde les libellés de date selon le type de preuve', () => {
    assert.equal(
      validationDateFieldLabel({
        isVirement: true,
        isCpam: false,
        isMutuelle: false,
        hasMutuellePaymentDate: false,
      }),
      'Date du crédit bancaire (JJ/MM/AAAA)',
    );
    assert.equal(
      validationDateFieldLabel({
        isVirement: false,
        isCpam: true,
        isMutuelle: false,
        hasMutuellePaymentDate: false,
      }),
      'Date de l’acte (JJ/MM/AAAA)',
    );
    assert.equal(
      validationDateFieldLabel({
        isVirement: false,
        isCpam: false,
        isMutuelle: true,
        hasMutuellePaymentDate: true,
      }),
      'Date des soins (JJ/MM/AAAA)',
    );
  });

  it('garde les sous-titres de validation', () => {
    assert.match(
      validationScreenSubtitle({
        createsCareOnValidate: true,
        isVirement: false,
        isInformationLine: false,
        isDestinataireLine: false,
        isCpamLine: false,
        isMutuelleLine: false,
      }),
      /créer le soin/,
    );
    assert.match(
      validationScreenSubtitle({
        createsCareOnValidate: false,
        isVirement: false,
        isInformationLine: false,
        isDestinataireLine: false,
        isCpamLine: true,
        isMutuelleLine: false,
      }),
      /versement Ameli/,
    );
  });

  it('traduit la source d’extraction', () => {
    assert.equal(validationSourceLabel('excel'), 'Excel');
    assert.equal(validationSourceLabel('pdf'), 'PDF');
    assert.equal(validationSourceLabel('fallback'), 'OCR');
    assert.equal(validationSourceLabel('manual'), 'saisie');
    assert.equal(validationSourceLabel('native'), 'native');
  });

  it('lit un paramètre de route texte', () => {
    assert.equal(firstSearchParamText('  Import partiel  '), 'Import partiel');
    assert.equal(firstSearchParamText(['a', '', 'b']), 'a\nb');
    assert.equal(firstSearchParamText(undefined), undefined);
  });
});
