// config/access.js : TOUTES les règles d'accès de l'application au même endroit.
import { ROLES } from './roles';

const GLOBAL_ROLES = [ROLES.SUPERADMIN, ROLES.TECHNICIEN];

export function isAllowed(rule, ctx) {
  if (!rule) return true;
  const { user, permissions = {}, modules = [] } = ctx;
  if (!user) return false;

  // Le module décide de l'USAGE ; superadmin et technicien (rôles globaux) y échappent.
  // Vérifié AVANT tout autre critère : la porte du module ne doit jamais être
  // court-circuitée par une règle anyOf combinée (sinon l'espace module serait
  // visible sans que le module ne soit activé).
  if (rule.module && !GLOBAL_ROLES.includes(user.role) && !modules.includes(rule.module)) {
    return false;
  }

  if (Array.isArray(rule.anyOf)) return rule.anyOf.some((r) => isAllowed(r, ctx));

  if (rule.roles && !rule.roles.includes(user.role)) return false;

  if (rule.permission) {
    const niveau = permissions[rule.permission] ?? 0;
    if (user.role !== ROLES.SUPERADMIN && niveau < (rule.niveau ?? 1)) return false;
  }

  return true;
}

export const ACCESS = {
  // Onglets / Sections principales
  entreprises: { permission: 'gerer_entreprises', niveau: 1 },
  sitesDepts: {
    anyOf: [
      { permission: 'gerer_sites', niveau: 1 },
      { permission: 'gerer_departements', niveau: 1 },
      { permission: 'gerer_entreprises', niveau: 1 },
    ],
  },
  pointeuses: {
    anyOf: [
      { permission: 'voir_pointeuses', niveau: 1 },
      { permission: 'gerer_pointeuses', niveau: 1 },
    ],
  },
  pointages: {
    anyOf: [
      { permission: 'voir_pointages', niveau: 1 },
      { roles: [ROLES.EMPLOYE] },
    ],
    roles: [ROLES.SUPERADMIN, ROLES.ADMIN, ROLES.RH, ROLES.TECHNICIEN, ROLES.EMPLOYE],
  },

  // Sections modulaires (architecture TangaFlow)
  sectionOrganisation: {
    anyOf: [
      { permission: 'gerer_entreprises', niveau: 1 },
      { permission: 'gerer_sites', niveau: 1 },
      { permission: 'gerer_departements', niveau: 1 },
      { permission: 'gerer_employes', niveau: 1 },
      { permission: 'gerer_horaires', niveau: 1 },
      { permission: 'gerer_jours_feries', niveau: 1 },
    ],
  },
  sectionPresences: {
    anyOf: [
      { permission: 'voir_presences', niveau: 1 },
      { permission: 'voir_pointages', niveau: 1 },
      { permission: 'gerer_presences', niveau: 1 },
      { roles: [ROLES.EMPLOYE] },
    ],
  },
  sectionAdmin: {
    anyOf: [
      { permission: 'generer_bios', niveau: 2 },
      { permission: 'gerer_modules', niveau: 2 },
      { permission: 'gerer_entreprises', niveau: 2 },
      { permission: 'gerer_utilisateurs', niveau: 2 },
    ],
  },

  // Accès par module
  moduleBiometrie: {
    module: 'biometrie',
    anyOf: [
      { permission: 'voir_pointeuses', niveau: 1 },
      { permission: 'gerer_pointeuses', niveau: 1 },
      { permission: 'gerer_employes', niveau: 1 },
      { permission: 'voir_pointages', niveau: 1 },
    ],
  },
  moduleQrcode: {
    module: 'qrcode',
  },
  moduleRfid: {
    module: 'rfid',
    anyOf: [
      { permission: 'voir_pointeuses', niveau: 1 },
      { permission: 'gerer_pointeuses', niveau: 1 },
      { permission: 'gerer_employes', niveau: 1 },
      { permission: 'voir_pointages', niveau: 1 },
    ],
  },

  // Actions
  creerEntreprise: {
    roles: [ROLES.SUPERADMIN, ROLES.TECHNICIEN],
    permission: 'creer_entreprise',
    niveau: 2,
  },
  genererBios: { permission: 'generer_bios', niveau: 2 },
  gererModules: {
    anyOf: [
      { permission: 'gerer_entreprises', niveau: 2 },
      { permission: 'gerer_modules', niveau: 2 },
    ],
  },
  equipements: {
    anyOf: [
      { permission: 'generer_bios', niveau: 2 },
      { permission: 'gerer_modules', niveau: 2 },
      { roles: [ROLES.SUPERADMIN] },
    ],
  },

  // Entrées secondaires
  menuModules: {
    anyOf: [
      { permission: 'gerer_entreprises', niveau: 2 },
      { permission: 'gerer_modules', niveau: 2 },
    ],
  },
  menuUtilisateurs: { permission: 'gerer_utilisateurs', niveau: 2 },
  creerUtilisateur: { permission: 'creer_comptes', niveau: 2 },
  menuEmployes: {
    anyOf: [
      { permission: 'gerer_employes', niveau: 1 },
      { permission: 'gerer_horaires', niveau: 1 },
      { permission: 'gerer_jours_feries', niveau: 1 },
    ],
  },
  menuRapports: {
    anyOf: [
      { permission: 'voir_presences', niveau: 1 },
      { permission: 'voir_pointages', niveau: 1 },
      { permission: 'gerer_presences', niveau: 1 },
      { roles: [ROLES.EMPLOYE] },
    ],
    roles: [ROLES.SUPERADMIN, ROLES.ADMIN, ROLES.RH, ROLES.TECHNICIEN, ROLES.EMPLOYE],
  },
  menuNotifications: null,
};
