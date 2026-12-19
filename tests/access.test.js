import { describe, it, expect } from 'vitest';
import { isAllowed, ACCESS } from '../src/config/access';
import { ROLES } from '../src/config/roles';
import { NIVEAU } from '../src/config/permissions';

const ctxAdmin = {
  user: { role: ROLES.ADMIN },
  permissions: {
    gerer_employes: NIVEAU.ECRITURE,
    gerer_sites: NIVEAU.LECTURE,
    gerer_entreprises: NIVEAU.ECRITURE,
    voir_pointages: NIVEAU.LECTURE,
    gerer_utilisateurs: NIVEAU.ECRITURE,
  },
  modules: ['qrcode', 'biometrie'],
};

describe('isAllowed — moteur de règles d’accès (desktop)', () => {
  it('aucune règle = accès accordé', () => {
    expect(isAllowed(null, ctxAdmin)).toBe(true);
    expect(isAllowed(undefined, ctxAdmin)).toBe(true);
  });

  it('pas d’utilisateur = refus', () => {
    expect(isAllowed(ACCESS.entreprises, { user: null })).toBe(false);
  });

  it('superadmin contourne tous les niveaux de permission', () => {
    const ctx = { user: { role: ROLES.SUPERADMIN }, permissions: {}, modules: [] };
    expect(isAllowed(ACCESS.genererBios, ctx)).toBe(true);
    expect(isAllowed(ACCESS.sectionAdmin, ctx)).toBe(true);
  });

  it('permission insuffisante (niveau 1 < niveau requis 2) = refus', () => {
    const ctx = {
      user: { role: ROLES.ADMIN },
      permissions: { generer_bios: NIVEAU.LECTURE },
      modules: [],
    };
    expect(isAllowed(ACCESS.genererBios, ctx)).toBe(false);
  });

  it('permission au bon niveau = accord', () => {
    expect(isAllowed(ACCESS.entreprises, ctxAdmin)).toBe(true);
  });

  it('rôle absent de la liste = refus', () => {
    const rule = { roles: [ROLES.SUPERADMIN, ROLES.TECHNICIEN] };
    expect(isAllowed(rule, ctxAdmin)).toBe(false);
    expect(isAllowed(rule, { user: { role: ROLES.TECHNICIEN }, permissions: {}, modules: [] })).toBe(true);
  });

  it('anyOf : un seul sous-règle suffisante', () => {
    const ctx = { user: { role: ROLES.ADMIN }, permissions: { gerer_departements: NIVEAU.ECRITURE }, modules: [] };
    expect(isAllowed(ACCESS.sitesDepts, ctx)).toBe(true);
    const ctxSans = { user: { role: ROLES.ADMIN }, permissions: {}, modules: [] };
    expect(isAllowed(ACCESS.sitesDepts, ctxSans)).toBe(false);
  });

  it('module inactif bloque, même avec une règle anyOf combinée (non-régression)', () => {
    // BUG corrigé : anyOf court-circuitait la vérification du module.
    const ctxSansModule = {
      user: { role: ROLES.ADMIN },
      permissions: { gerer_employes: NIVEAU.ECRITURE, voir_pointeuses: NIVEAU.LECTURE },
      modules: [],
    };
    expect(isAllowed(ACCESS.moduleBiometrie, ctxSansModule)).toBe(false);
    expect(isAllowed(ACCESS.moduleRfid, ctxSansModule)).toBe(false);

    const ctxTech = {
      user: { role: ROLES.TECHNICIEN },
      permissions: { gerer_employes: NIVEAU.ECRITURE, voir_pointeuses: NIVEAU.LECTURE },
      modules: [],
    };
    expect(isAllowed(ACCESS.moduleBiometrie, ctxTech)).toBe(true);
  });

  it('règle combinée roles + permission : les deux doivent passer', () => {
    const ctxSansPerm = { user: { role: ROLES.ADMIN }, permissions: {}, modules: [] };
    expect(isAllowed(ACCESS.pointages, ctxSansPerm)).toBe(false);
    expect(isAllowed(ACCESS.pointages, ctxAdmin)).toBe(true);
  });
});

describe('ACCESS — règles clés du produit (desktop)', () => {
  it('le technicien ne peut PAS générer un BIOS (réservé superadmin via permission niveau 2)', () => {
    const ctxTech = { user: { role: ROLES.TECHNICIEN }, permissions: {}, modules: [] };
    expect(isAllowed(ACCESS.genererBios, ctxTech)).toBe(false);
    expect(isAllowed(ACCESS.moduleQrcode, ctxTech)).toBe(true);
  });

  it('un employé ne voit que presences/pointages', () => {
    const ctxEmp = { user: { role: ROLES.EMPLOYE }, permissions: {}, modules: [] };
    expect(isAllowed(ACCESS.pointages, ctxEmp)).toBe(true);
    expect(isAllowed(ACCESS.menuUtilisateurs, ctxEmp)).toBe(false);
    expect(isAllowed(ACCESS.entreprises, ctxEmp)).toBe(false);
  });

  it('gestion des utilisateurs exige le niveau écriture', () => {
    const ctxLecture = { user: { role: ROLES.ADMIN }, permissions: { gerer_utilisateurs: NIVEAU.LECTURE }, modules: [] };
    expect(isAllowed(ACCESS.menuUtilisateurs, ctxLecture)).toBe(false);
    const ctxEcriture = { user: { role: ROLES.ADMIN }, permissions: { gerer_utilisateurs: NIVEAU.ECRITURE }, modules: [] };
    expect(isAllowed(ACCESS.menuUtilisateurs, ctxEcriture)).toBe(true);
  });
});