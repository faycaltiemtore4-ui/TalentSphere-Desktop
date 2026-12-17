// services/presences.js
const { getDB, generateId } = require("../db");

const WEEKDAY_MAP = {
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
  Sun: 7,
};

function getLocalDateParts(isoString, timeZone = "Africa/Ouagadougou") {
  const d = new Date(isoString);
  const tz = timeZone || "Africa/Ouagadougou";

  const formatWithTz = (zone) => {
    const fmt = new Intl.DateTimeFormat("en-US", {
      timeZone: zone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      weekday: "short",
    });
    const parts = Object.fromEntries(
      fmt.formatToParts(d).map((p) => [p.type, p.value]),
    );
    const dateStr = `${parts.year}-${parts.month}-${parts.day}`;
    const hour = Number(parts.hour) % 24;
    const minute = Number(parts.minute);
    const dayOfWeek = WEEKDAY_MAP[parts.weekday] || (d.getUTCDay() === 0 ? 7 : d.getUTCDay());
    return { dateStr, minutes: hour * 60 + minute, dayOfWeek };
  };

  try {
    return formatWithTz(tz);
  } catch {
    return formatWithTz("UTC");
  }
}

function timeToMinutes(hhmm) {
  if (!hhmm || !/^\d{2}:\d{2}$/.test(hhmm)) return null;
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

function dayOfWeekFromDateStr(dateStr) {
  const d = new Date(`${dateStr}T12:00:00Z`);
  const day = d.getUTCDay();
  return day === 0 ? 7 : day;
}

/**
 * Calcule et enregistre (upsert) la présence journalière d'un employé pour une date YYYY-MM-DD.
 * Préserve une justification RH déjà enregistrée (est_justifie = 1).
 */
async function recalculerPresenceJour({ employeId, dateStr }) {
  const db = getDB();

  const resEmp = await db.execute({
    sql: `SELECT e.id, e.entreprise_id, e.site_id, e.statut, ent.fuseau
          FROM employes e
          LEFT JOIN entreprises ent ON e.entreprise_id = ent.id
          WHERE e.id = ?`,
    args: [employeId],
  });
  const emp = resEmp.rows[0];
  if (!emp) return null;

  const fuseau = emp.fuseau || "Africa/Ouagadougou";

  // 1. Horaire actif à cette date
  const resHor = await db.execute({
    sql: `SELECT h.*
          FROM employes_horaires eh
          JOIN horaires h ON h.id = eh.horaire_id
          WHERE eh.employe_id = ?
            AND date(eh.date_debut) <= ?
            AND (eh.date_fin IS NULL OR date(eh.date_fin) >= ?)
          ORDER BY eh.date_debut DESC
          LIMIT 1`,
    args: [employeId, dateStr, dateStr],
  });
  const horaire = resHor.rows[0] || null;

  // 2. Jour férié applicable (entreprise ou site)
  const resFerie = await db.execute({
    sql: `SELECT id, nom FROM jours_feries
          WHERE entreprise_id = ? AND date = ? AND (site_id IS NULL OR site_id = ?)
          LIMIT 1`,
    args: [emp.entreprise_id, dateStr, emp.site_id || ""],
  });
  const ferie = resFerie.rows[0] || null;

  // 3. Pointages acceptés autour de cette date (fenêtre +/- 1 jour UTC, filtrés au fuseau local)
  const dCenter = new Date(`${dateStr}T00:00:00Z`);
  const dayBefore = new Date(dCenter.getTime() - 24 * 3600 * 1000).toISOString();
  const dayAfter = new Date(dCenter.getTime() + 48 * 3600 * 1000).toISOString();

  const resPts = await db.execute({
    sql: `SELECT id, date, type_pointage, time_unknown
          FROM pointages
          WHERE employe_id = ? AND resultat = 'accepte' AND date >= ? AND date <= ?
          ORDER BY date ASC`,
    args: [employeId, dayBefore, dayAfter],
  });

  const scans = resPts.rows
    .map((p) => ({ ...p, local: getLocalDateParts(p.date, fuseau) }))
    .filter((p) => p.local.dateStr === dateStr);

  // 4. Vérifier si déjà justifiée en base
  const resExist = await db.execute({
    sql: "SELECT id, est_justifie, motif_justification, justifie_par, justifie_le FROM presences_jour WHERE employe_id = ? AND date = ?",
    args: [employeId, dateStr],
  });
  const existing = resExist.rows[0] || null;

  let premiereEntree = null;
  let derniereSortie = null;
  let tempsTravailleMin = 0;
  let retardMin = 0;

  if (scans.length > 0) {
    premiereEntree = scans[0].date;
    if (scans.length > 1 || scans[scans.length - 1].type_pointage === "sortie") {
      derniereSortie = scans[scans.length - 1].date;
    }

    // Calcul du temps travaillé par paires (entrée -> sortie), sinon première -> dernière
    let openEntry = null;
    for (const s of scans) {
      if (s.type_pointage === "entree" && !openEntry) {
        openEntry = s;
      } else if (s.type_pointage === "sortie" && openEntry) {
        const diff = Math.floor((new Date(s.date) - new Date(openEntry.date)) / 60000);
        if (diff > 0) tempsTravailleMin += diff;
        openEntry = null;
      }
    }
    if (tempsTravailleMin === 0 && premiereEntree && derniereSortie) {
      const diff = Math.floor((new Date(derniereSortie) - new Date(premiereEntree)) / 60000);
      if (diff > 0) tempsTravailleMin = diff;
    }

    // Déduction de la pause si l'employé a travaillé à travers la pause prévue
    if (horaire && premiereEntree && derniereSortie) {
      const pDeb = timeToMinutes(horaire.pause_debut);
      const pFin = timeToMinutes(horaire.pause_fin);
      const firstMin = scans[0].local.minutes;
      const lastMin = scans[scans.length - 1].local.minutes;
      if (pDeb !== null && pFin !== null && pFin > pDeb && firstMin < pDeb && lastMin > pFin) {
        tempsTravailleMin = Math.max(0, tempsTravailleMin - (pFin - pDeb));
      }
    }
  }

  // Calcul du retard (hors jours fériés, hors jours de repos, hors pointages time_unknown)
  const jourSemaine = dayOfWeekFromDateStr(dateStr);
  const joursActifs = horaire
    ? horaire.jours_semaine.split(",").map(Number)
    : [1, 2, 3, 4, 5];
  const isJourTravaille = joursActifs.includes(jourSemaine);

  if (!ferie && isJourTravaille && horaire && scans.length > 0 && !scans[0].time_unknown) {
    const debutPrevu = timeToMinutes(horaire.heure_debut);
    if (debutPrevu !== null) {
      const diff = scans[0].local.minutes - debutPrevu;
      if (diff > 0) retardMin = diff;
    }
  }

  let statut;
  if (existing && existing.est_justifie === 1) {
    statut = "justifie";
  } else if (ferie) {
    statut = scans.length > 0 ? "ferie_travaille" : "ferie";
  } else if (scans.length > 0) {
    const tol = horaire ? Number(horaire.tolerance_retard_min ?? 15) : 15;
    statut = isJourTravaille && retardMin > tol ? "retard" : "present";
  } else if (!isJourTravaille) {
    statut = "repos";
  } else {
    statut = "absent";
  }

  const now = new Date().toISOString();
  const id = existing ? existing.id : generateId();

  await db.execute({
    sql: `INSERT INTO presences_jour (
            id, employe_id, entreprise_id, site_id, date, statut,
            premiere_entree, derniere_sortie, temps_travaille_min, retard_min,
            est_justifie, motif_justification, justifie_par, justifie_le, calcule_le
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(employe_id, date) DO UPDATE SET
            entreprise_id = excluded.entreprise_id,
            site_id = excluded.site_id,
            statut = excluded.statut,
            premiere_entree = excluded.premiere_entree,
            derniere_sortie = excluded.derniere_sortie,
            temps_travaille_min = excluded.temps_travaille_min,
            retard_min = excluded.retard_min,
            calcule_le = excluded.calcule_le`,
    args: [
      id,
      employeId,
      emp.entreprise_id,
      emp.site_id || null,
      dateStr,
      statut,
      premiereEntree,
      derniereSortie,
      tempsTravailleMin,
      retardMin,
      existing ? existing.est_justifie : 0,
      existing ? existing.motif_justification : null,
      existing ? existing.justifie_par : null,
      existing ? existing.justifie_le : null,
      now,
    ],
  });

  return {
    id,
    employe_id: employeId,
    entreprise_id: emp.entreprise_id,
    site_id: emp.site_id || null,
    date: dateStr,
    statut,
    premiere_entree: premiereEntree,
    derniere_sortie: derniereSortie,
    temps_travaille_min: tempsTravailleMin,
    retard_min: retardMin,
    est_justifie: existing ? existing.est_justifie : 0,
    motif_justification: existing ? existing.motif_justification : null,
    calcule_le: now,
  };
}

module.exports = {
  getLocalDateParts,
  recalculerPresenceJour,
};
