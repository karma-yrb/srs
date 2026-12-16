import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { confirmDelete } from './confirmDelete';

describe('confirmDelete', () => {
  it('appelle onConfirm quand l’utilisateur valide', async () => {
    let called = false;
    const confirm = async () => true;
    const ok = await confirmDelete(confirm, {
      title: 'Supprimer ?',
      message: 'Message',
      onConfirm: () => {
        called = true;
      },
    });
    assert.equal(ok, true);
    assert.equal(called, true);
  });

  it('n’appelle pas onConfirm quand l’utilisateur annule', async () => {
    let called = false;
    const confirm = async () => false;
    const ok = await confirmDelete(confirm, {
      title: 'Supprimer ?',
      message: 'Message',
      onConfirm: () => {
        called = true;
      },
    });
    assert.equal(ok, false);
    assert.equal(called, false);
  });

  it('passe tone danger et le libellé par défaut', async () => {
    let seen: unknown;
    const confirm = async (options: unknown) => {
      seen = options;
      return false;
    };
    await confirmDelete(confirm, {
      title: 'Titre',
      message: 'Corps',
      onConfirm: () => undefined,
    });
    assert.deepEqual(seen, {
      title: 'Titre',
      message: 'Corps',
      tone: 'danger',
      confirmLabel: 'Supprimer',
    });
  });
});
