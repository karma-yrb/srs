import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  captureReloadHref,
  normalizeReloadHref,
  parseRemoteVersion,
  shouldOfferUpdate,
  shouldRestoreReloadHref,
  shouldShowUpdateOffer,
  versionJsonUrl,
} from './pwaUpdate';

describe('parseRemoteVersion', () => {
  it('lit une version semver', () => {
    assert.equal(parseRemoteVersion({ version: '0.38.0' }), '0.38.0');
  });

  it('refuse un payload invalide', () => {
    assert.equal(parseRemoteVersion(null), null);
    assert.equal(parseRemoteVersion({ version: 'latest' }), null);
    assert.equal(parseRemoteVersion({ version: 38 }), null);
  });
});

describe('shouldOfferUpdate', () => {
  it('propose le rechargement si la version distante diffère', () => {
    assert.equal(shouldOfferUpdate('0.37.2', '0.38.0'), true);
    assert.equal(shouldOfferUpdate('0.38.0', '0.38.0'), false);
    assert.equal(shouldOfferUpdate('0.38.0', null), false);
  });
});

describe('shouldShowUpdateOffer', () => {
  it('masque l’offre déjà reportée pour cette version', () => {
    assert.equal(shouldShowUpdateOffer('0.37.2', '0.38.0', null), true);
    assert.equal(shouldShowUpdateOffer('0.37.2', '0.38.0', '0.38.0'), false);
    assert.equal(shouldShowUpdateOffer('0.37.2', '0.38.1', '0.38.0'), true);
  });
});

describe('reload href', () => {
  it('capture le chemin, la query et le hash', () => {
    assert.equal(
      captureReloadHref({
        pathname: '/srs/preuves',
        search: '?lot=1',
        hash: '#file',
      }),
      '/srs/preuves?lot=1#file',
    );
  });

  it('n’accepte que les chemins internes /srs', () => {
    assert.equal(normalizeReloadHref('/srs/soins'), '/srs/soins');
    assert.equal(normalizeReloadHref('/srs/'), '/srs/');
    assert.equal(normalizeReloadHref('/srs'), '/srs');
    assert.equal(normalizeReloadHref('https://evil.example/srs/'), null);
    assert.equal(normalizeReloadHref('//evil.example'), null);
    assert.equal(normalizeReloadHref('/autre'), null);
  });

  it('restaure seulement si la page courante n’est pas celle mémorisée', () => {
    assert.equal(shouldRestoreReloadHref('/srs/', '/srs/preuves'), true);
    assert.equal(shouldRestoreReloadHref('/srs/preuves', '/srs/preuves'), false);
    assert.equal(shouldRestoreReloadHref('/srs/preuves', null), false);
  });
});

describe('versionJsonUrl', () => {
  it('évite le cache HTTP', () => {
    assert.equal(
      versionJsonUrl('https://karma-yrb.github.io', '/srs', 42),
      'https://karma-yrb.github.io/srs/version.json?t=42',
    );
  });
});
