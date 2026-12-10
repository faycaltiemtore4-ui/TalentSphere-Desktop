import { ROLES } from '../config/roles';
import { PERMISSIONS, NIVEAU } from '../config/permissions';
import { isAllowed } from '../config/access';
import { colors } from '../theme/colors';

export const NOTIF_NATURES = {
  pointage: { label: 'Pointage', defaultTone: 'success' },
  retard: { label: 'Retard', defaultTone: 'warning' },
  securite: { label: 'Sécurité', defaultTone: 'error' },
  site: { label: 'Site', defaultTone: 'success' },
  departement: { label: 'Département', defaultTone: 'success' },
  employe: { label: 'Employé', defaultTone: 'success' },
  horaire: { label: 'Horaire', defaultTone: 'success' },
  enrolement: { label: 'Enrôlement', defaultTone: 'success' },
  equipement: { label: 'Équipement', defaultTone: 'info' },
  entreprise: { label: 'Entreprise', defaultTone: 'success' },
  utilisateur: { label: 'Utilisateur', defaultTone: 'info' },
  module: { label: 'Module', defaultTone: 'info' },
  presence: { label: 'Présence / Paie', defaultTone: 'info' },
  erreur: { label: 'Défaut', defaultTone: 'error' },
  systeme: { label: 'Notification', defaultTone: 'info' },
};

export function getToneStyle(tone = 'info') {
  const stylesByTone = {
    success: {
      label: 'Succès',
      bg: colors.successSoft,
      border: colors.successBorder,
      accent: colors.success,
      text: colors.successText,
      subText: colors.successText,
      pillBg: colors.successSoft,
      pillText: colors.successText,
    },
    error: {
      label: 'Échec',
      bg: colors.dangerSoft,
      border: colors.dangerBorder,
      accent: colors.danger,
      text: colors.dangerText,
      subText: colors.dangerText,
      pillBg: colors.dangerSoft,
      pillText: colors.dangerText,
    },
    warning: {
      label: 'Alerte',
      bg: colors.warningSoft,
      border: colors.warningBorder,
      accent: colors.warning,
      text: colors.warningText,
      subText: colors.warningText,
      pillBg: colors.warningSoft,
      pillText: colors.warningText,
    },
    info: {
      label: 'Info',
      bg: colors.infoSoft,
      border: colors.infoBorder,
      accent: colors.primary,
      text: colors.infoText,
      subText: colors.infoText,
      pillBg: colors.infoSoft,
      pillText: colors.infoText,
    },
  };
  return stylesByTone[tone] || stylesByTone.info;
}

export const TONE_STYLES = {
  get success() { return getToneStyle('success'); },
  get error() { return getToneStyle('error'); },
  get warning() { return getToneStyle('warning'); },
  get info() { return getToneStyle('info'); },
};

export function getNotificationMeta(nature = 'systeme', tone) {
  const nat = NOTIF_NATURES[nature] || NOTIF_NATURES.systeme;
  const resolvedTone = ['success', 'error', 'warning', 'info'].includes(tone)
    ? tone
    : nat.defaultTone || 'info';
  return {
    nature: NOTIF_NATURES[nature] ? nature : 'systeme',
    natureLabel: nat.label,
    tone: resolvedTone,
    palette: getToneStyle(resolvedTone),
  };
}

/**
 * Filtre strict par rôle et périmètre pour les notifications reçues en direct
 * (actions d'autres utilisateurs ou événements matériels ESP32/QR).
 */
export function canSeeLiveNotification(event, authCtx, scopeCtx, prefs = {}) {
  const user = authCtx?.user;
  if (!user) return false;
  if (prefs.live_banners_enabled === false) return false;

  const role = user.role;
  const nature = event?.nature || 'systeme';
  const entrepriseId = event?.entrepriseId ?? event?.entreprise_id ?? null;
  const siteId = event?.siteId ?? event?.site_id ?? null;

  if (nature === 'site' || nature === 'departement') {
    if (role !== ROLES.SUPERADMIN && role !== ROLES.TECHNICIEN) {
      return false;
    }
  } else if (nature === 'employe' || nature === 'horaire' || nature === 'enrolement') {
    if (![ROLES.SUPERADMIN, ROLES.TECHNICIEN, ROLES.ADMIN, ROLES.RH].includes(role)) {
      return false;
    }
  } else if (nature === 'pointage' || nature === 'retard' || nature === 'securite') {
    const canSeePointages = isAllowed(
      { permission: PERMISSIONS.VOIR_POINTAGES, niveau: NIVEAU.LECTURE },
      authCtx
    );
    if (!canSeePointages) return false;
    if (nature === 'retard' && prefs.retard_employe === false) return false;
    if (nature === 'securite' && prefs.empreinte_inconnue === false) return false;
  } else if (nature === 'equipement') {
    if (
      role !== ROLES.SUPERADMIN &&
      role !== ROLES.TECHNICIEN &&
      !isAllowed({ permission: PERMISSIONS.VOIR_POINTEUSES, niveau: NIVEAU.LECTURE }, authCtx)
    ) {
      return false;
    }
    if (event?.tone === 'error' && prefs.pointeuse_hors_ligne === false) return false;
  } else if (nature === 'entreprise' || nature === 'utilisateur' || nature === 'module') {
    if (role !== ROLES.SUPERADMIN) return false;
  }

  if (!scopeCtx?.isGlobal) {
    const allowedEnts = Array.isArray(scopeCtx?.entrepriseIds)
      ? scopeCtx.entrepriseIds.map(String)
      : [];
    if (entrepriseId != null && entrepriseId !== '' && allowedEnts.length > 0) {
      if (!allowedEnts.includes(String(entrepriseId))) {
        return false;
      }
    } else if (role === ROLES.ADMIN && user.entreprise_id && entrepriseId != null && entrepriseId !== '') {
      if (String(user.entreprise_id) !== String(entrepriseId)) {
        return false;
      }
    }

    if (scopeCtx?.isRestrictedToSites && Array.isArray(scopeCtx?.siteIds)) {
      const allowedSites = scopeCtx.siteIds.map(String);
      if (siteId != null && siteId !== '' && !allowedSites.includes(String(siteId))) {
        return false;
      }
    }
  }

  return true;
}

export function classifyPointageEntry(pt, empMap = {}) {
  const empName =
    [pt.employe_prenom || pt.employe?.prenom, pt.employe_nom || pt.employe?.nom]
      .filter(Boolean)
      .join(' ') ||
    pt.employe_nom_complet ||
    pt.nom ||
    (pt.employe_id ? empMap[String(pt.employe_id)] : '') ||
    (pt.employe_id ? `Employé #${pt.employe_id}` : 'Badge / Empreinte');

  const methodeRaw = String(pt.methode || pt.type || pt.mode || 'biometrie').toUpperCase();
  const siteInfo = pt.site_nom || pt.pointeuse_nom || pt.serial_pointeuse || '';
  const dir = pt.type_pointage || pt.sens || '';

  const isFailed =
    pt.resultat === 'inconnu' ||
    pt.resultat === 'refuse' ||
    pt.statut === 'echec' ||
    pt.succes === false;

  if (isFailed) {
    return {
      nature: 'securite',
      tone: 'error',
      title: pt.resultat === 'refuse' ? 'Pointage refusé' : 'Empreinte / Badge inconnu',
      message: [siteInfo || methodeRaw, empName !== 'Badge / Empreinte' ? empName : null]
        .filter(Boolean)
        .join(' • '),
      entrepriseId: pt.entreprise_id ?? null,
      siteId: pt.site_id ?? null,
    };
  }

  const isLate =
    pt.statut_presence === 'retard' ||
    Boolean(pt.en_retard) ||
    Number(pt.retard_minutes || 0) > 0;

  if (isLate) {
    const mins = Number(pt.retard_minutes || 0);
    return {
      nature: 'retard',
      tone: 'warning',
      title: `Pointage en retard : ${empName}`,
      message: [mins > 0 ? `+${mins} min` : 'Retard détecté', siteInfo || methodeRaw]
        .filter(Boolean)
        .join(' • '),
      entrepriseId: pt.entreprise_id ?? null,
      siteId: pt.site_id ?? null,
    };
  }

  return {
    nature: 'pointage',
    tone: 'success',
    title: `Pointage enregistré : ${empName}`,
    message: [dir ? dir.toUpperCase() : methodeRaw, siteInfo].filter(Boolean).join(' • '),
    entrepriseId: pt.entreprise_id ?? null,
    siteId: pt.site_id ?? null,
  };
}

export function classifyAdminLog(log) {
  const text = `${log?.action || ''} ${log?.description || ''} ${log?.details || ''}`.trim();
  const lower = text.toLowerCase();

  let nature = 'systeme';
  if (lower.includes('departement') || lower.includes('département')) nature = 'departement';
  else if (lower.includes('site')) nature = 'site';
  else if (lower.includes('enroll') || lower.includes('enrol') || lower.includes('enrôl') || lower.includes('empreinte')) nature = 'enrolement';
  else if (lower.includes('horaire') || lower.includes('ferie') || lower.includes('férié')) nature = 'horaire';
  else if (lower.includes('employe') || lower.includes('employé')) nature = 'employe';
  else if (lower.includes('pointage') || lower.includes('badge')) nature = 'pointage';
  else if (lower.includes('pointeuse') || lower.includes('equipement') || lower.includes('équipement') || lower.includes('bios')) nature = 'equipement';
  else if (lower.includes('entreprise')) nature = 'entreprise';
  else if (lower.includes('utilisateur')) nature = 'utilisateur';
  else if (lower.includes('module')) nature = 'module';

  let tone = 'info';
  if (lower.includes('echec') || lower.includes('échec') || lower.includes('erreur') || lower.includes('refus') || lower.includes('inconnu') || lower.includes('hors ligne')) {
    tone = 'error';
  } else if (lower.includes('retard') || lower.includes('archiv') || lower.includes('supprim') || lower.includes('desactiv')) {
    tone = 'warning';
  } else if (lower.includes('cree') || lower.includes('créé') || lower.includes('ajout') || lower.includes('reussi') || lower.includes('réussi') || lower.includes('enregistr') || lower.includes('valide') || lower.includes('activ')) {
    tone = 'success';
  }

  return {
    nature,
    tone,
    title: log?.action || 'Activité système',
    message: log?.description || log?.details || '',
    entrepriseId: log?.entreprise_id ?? null,
    siteId: log?.site_id ?? null,
  };
}
