import { describe, it, expect } from 'vitest';
import { normalizeError } from '../src/services/http/errors';

describe('normalizeError — messages utilisateur des erreurs API (desktop)', () => {
  it('priorise le message du serveur', () => {
    const err = normalizeError({
      response: { status: 409, data: { error: 'Le QR ne correspond pas au site' } },
    });
    expect(err.message).toBe('Le QR ne correspond pas au site');
    expect(err.status).toBe(409);
  });

  it('messages par défaut par statut', () => {
    expect(
      normalizeError({ response: { status: 403, data: {} } }).message
    ).toBe("Vous n'avez pas le droit de faire cette action.");
    expect(normalizeError({ response: { status: 404, data: {} } }).message).toBe(
      'Élément introuvable.'
    );
    expect(normalizeError({ response: { status: 500, data: {} } }).message).toBe(
      'Erreur du serveur, réessayez plus tard.'
    );
  });

  it('timeout et serveur injoignable', () => {
    const timeout = normalizeError({ code: 'ECONNABORTED' });
    expect(timeout.message).toContain('temps à répondre');
    const offline = normalizeError({ request: {} });
    expect(offline.message).toBe('Pas de connexion au serveur.');
  });

  it('erreur sans réponse ni statut = message générique', () => {
    const err = normalizeError({});
    expect(err.message).toBe('Une erreur est survenue.');
    expect(err.status).toBeUndefined();
  });
});