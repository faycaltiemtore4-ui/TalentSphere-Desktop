import { ROLES, ROLE_LABELS } from '../../../config/roles';
import { PERMISSIONS } from '../../../config/permissions';
import { colors } from '../../../theme/colors';

export const PERM_LABELS = {
  [PERMISSIONS.CREER_ENTREPRISE]: 'Créer une entreprise',
  [PERMISSIONS.GERER_ENTREPRISES]: 'Gérer entreprises',
  [PERMISSIONS.GERER_MODULES]: 'Gérer modules entreprise',
  [PERMISSIONS.GERER_UTILISATEURS]: 'Gérer utilisateurs & droits',
  [PERMISSIONS.CREER_COMPTES]: 'Créer des comptes',
  [PERMISSIONS.CREER_SITES]: 'Créer des sites',
  [PERMISSIONS.GERER_SITES]: 'Gérer sites',
  [PERMISSIONS.GERER_DEPARTEMENTS]: 'Gérer départements',
  [PERMISSIONS.GERER_EMPLOYES]: 'Gérer employés & enrôlement',
  [PERMISSIONS.GERER_HORAIRES]: 'Gérer horaires',
  [PERMISSIONS.GERER_JOURS_FERIES]: 'Gérer jours fériés',
  [PERMISSIONS.GENERER_BIOS]: 'Générer codes BIOS',
  [PERMISSIONS.VOIR_POINTEUSES]: 'Voir pointeuses',
  [PERMISSIONS.GERER_POINTEUSES]: 'Gérer pointeuses',
  [PERMISSIONS.VOIR_POINTAGES]: 'Voir pointages',
  [PERMISSIONS.VOIR_PRESENCES]: 'Voir présences quotidiennes',
  [PERMISSIONS.GERER_PRESENCES]: 'Gérer / justifier présences',
  [PERMISSIONS.JUSTIFIER_MES_PRESENCES]: 'Demander une justification de mes absences',
};

export function normalizePerms(raw = {}) {
  const out = {};
  for (const code of Object.values(PERMISSIONS)) {
    const entry = raw[code];
    if (entry && typeof entry === 'object') {
      out[code] = { niveau: Number(entry.niveau ?? 0), source: entry.source || 'role' };
    } else {
      out[code] = { niveau: Number(entry ?? 0), source: 'role' };
    }
  }
  return out;
}

export function extractIdsFromList(arr = []) {
  if (!Array.isArray(arr)) return [];
  return arr
    .map((item) => {
      if (item && typeof item === 'object') {
        return item.id ?? item.site_id ?? item.entreprise_id ?? null;
      }
      return item;
    })
    .filter((v) => v !== null && v !== undefined && v !== '')
    .map(String);
}

export const ROLE_ORDER = [
  ROLES.SUPERADMIN,
  ROLES.ADMIN,
  ROLES.RH,
  ROLES.TECHNICIEN,
  ROLES.EMPLOYE,
];

export const ROLE_SHORT_LABELS = {
  [ROLES.SUPERADMIN]: 'Superadmin',
  [ROLES.ADMIN]: 'Admin',
  [ROLES.RH]: 'RH',
  [ROLES.TECHNICIEN]: 'Tech.',
  [ROLES.EMPLOYE]: 'Employé',
};

export const ROLE_DESCRIPTIONS = {
  [ROLES.SUPERADMIN]: 'Accès complet à toute la plateforme',
  [ROLES.ADMIN]: 'Administration et gestion des entreprises',
  [ROLES.RH]: 'Gestion RH, présences et employés',
  [ROLES.TECHNICIEN]: 'Installation, pointeuses et support multi-sites',
  [ROLES.EMPLOYE]: 'Portail personnel et pointage employé',
};

export const ROLE_BADGE_STYLES = {
  [ROLES.SUPERADMIN]: {
    bg: colors.violetSoft,
    border: colors.violetBorder,
    text: colors.violetText,
    accent: colors.violet,
  },
  [ROLES.ADMIN]: {
    bg: colors.infoSoft,
    border: colors.infoBorder,
    text: colors.infoText,
    accent: colors.primary,
  },
  [ROLES.RH]: {
    bg: colors.warningSoft,
    border: colors.warningBorder,
    text: colors.warningText,
    accent: colors.warning,
  },
  [ROLES.TECHNICIEN]: {
    bg: colors.tealSoft,
    border: colors.tealBorder,
    text: colors.tealText,
    accent: colors.teal,
  },
  [ROLES.EMPLOYE]: {
    bg: colors.surfaceMuted,
    border: colors.border,
    text: colors.textMuted,
    accent: colors.secondary,
  },
};

export function getUserDisplayName(u) {
  return [u?.employe_prenom, u?.employe_nom].filter(Boolean).join(' ').trim();
}

export function getRoleRank(role) {
  const idx = ROLE_ORDER.indexOf(role);
  return idx === -1 ? ROLE_ORDER.length : idx;
}

export function sortUsersInGroup(items = []) {
  return [...items].sort((a, b) => {
    const roleDiff = getRoleRank(a.role) - getRoleRank(b.role);
    if (roleDiff !== 0) return roleDiff;
    const aDisabled = a.statut === 'desactive' ? 1 : 0;
    const bDisabled = b.statut === 'desactive' ? 1 : 0;
    if (aDisabled !== bDisabled) return aDisabled - bDisabled;
    const entCmp = String(a.entreprise_nom || '').localeCompare(String(b.entreprise_nom || ''), 'fr');
    if (entCmp !== 0) return entCmp;
    const aLabel = getUserDisplayName(a) || a.email || '';
    const bLabel = getUserDisplayName(b) || b.email || '';
    return String(aLabel).localeCompare(String(bLabel), 'fr');
  });
}

export function formatRoleBreakdown(items = []) {
  const counts = {};
  for (const u of items) {
    const r = u.role || 'autre';
    counts[r] = (counts[r] || 0) + 1;
  }
  const parts = [];
  for (const r of ROLE_ORDER) {
    if (!counts[r]) continue;
    const short = ROLE_SHORT_LABELS[r] || ROLE_LABELS[r] || r;
    const label = counts[r] > 1 && r === ROLES.EMPLOYE ? 'Employés' : short;
    parts.push(`${counts[r]} ${label}`);
  }
  return parts.join(' · ');
}
