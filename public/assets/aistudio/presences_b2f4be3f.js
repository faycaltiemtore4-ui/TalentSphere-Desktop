// routes/presences.js
const express = require("express");
const { getDB } = require("../db");
const { oid, text } = require("../utils");
const requirePermission = require("../middleware/permissions");
const { scopeWhere, canSite } = require("../middleware/scope");
const {
  getLocalDateParts,
  recalculerPresenceJour,
} = require("../services/presences");
const { logAction } = require("../services/logger");

const router = express.Router();
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function listDatesBetween(du, au, maxDays = 31) {
  const start = new Date(`${du}T12:00:00Z`);
  const end = new Date(`${au}T12:00:00Z`);
  if (isNaN(start) || isNaN(end) || end < start) return null;
  const diffDays = Math.round((end - start) / (24 * 3600 * 1000)) + 1;
  if (diffDays > maxDays) return { tooLarge: true, diffDays };
  const dates = [];
  for (let i = 0; i < diffDays; i++) {
    const d = new Date(start.getTime() + i * 24 * 3600 * 1000);
    dates.push(d.toISOString().split("T")[0]);
  }
  return { dates };
}

// GET /api/presences?date=YYYY-MM-DD (ou du=&au=)&entreprise_id=&site_id=&employe_id=&statut=
router.get(
  "/presences",
  requirePermission("voir_presences", 1),
  async (req, res) => {
    try {
      const todayStr = getLocalDateParts(new Date().toISOString()).dateStr;
      let du = req.query.date || req.query.du || todayStr;
      let au = req.query.date || req.query.au || du;

      if (!DATE_RE.test(du) || !DATE_RE.test(au)) {
        return res
          .status(400)
          .json({ error: "Format de date invalide (YYYY-MM-DD)" });
      }

      const range = listDatesBetween(du, au, 31);
      if (!range) {
        return res.status(400).json({ error: "Plage de dates invalide" });
      }
      if (range.tooLarge) {
        return res.status(400).json({
          error: "Plage maximale de 31 jours par requête",
        });
      }

      // 1. Récupérer les employés actifs dans le périmètre et filtres
      let empSql = "SELECT id, entreprise_id, site_id, nom, prenom, matricule, poste FROM employes";
      const empArgs = [];
      const empConds = ["statut = 'actif'"];

      const sc = scopeWhere(req.user.scope);
      if (sc.clause) {
        empConds.push(sc.clause);
        empArgs.push(...sc.args);
      }

      for (const [param, col] of [
        ["entreprise_id", "entreprise_id"],
        ["site_id", "site_id"],
        ["employe_id", "id"],
      ]) {
        if (req.query[param]) {
          const val = oid(req.query[param]);
          if (!val)
            return res.status(400).json({ error: `${param} invalide` });
          empConds.push(`${col} = ?`);
          empArgs.push(val);
        }
      }

      empSql += " WHERE " + empConds.join(" AND ") + " ORDER BY nom ASC";
      const resEmps = await getDB().execute({ sql: empSql, args: empArgs });
      const employes = resEmps.rows;

      if (employes.length === 0) {
        return res.json({
          du,
          au,
          resume: {
            total: 0,
            presents: 0,
            retards: 0,
            absents: 0,
            feries: 0,
            feries_travailles: 0,
            repos: 0,
            justifies: 0,
          },
          presences: [],
        });
      }

      // 2. Charger les présences déjà calculées pour ces employés et dates
      const empIds = employes.map((e) => e.id);
      const empMarks = empIds.map(() => "?").join(",");
      const resExist = await getDB().execute({
        sql: `SELECT * FROM presences_jour WHERE employe_id IN (${empMarks}) AND date >= ? AND date <= ?`,
        args: [...empIds, du, au],
      });

      const byKey = new Map();
      for (const row of resExist.rows) {
        byKey.set(`${row.employe_id}_${row.date}`, row);
      }

      // 3. Calculer à la volée les lignes manquantes
      const empById = new Map(employes.map((e) => [e.id, e]));
      const allRows = [];

      for (const emp of employes) {
        for (const d of range.dates) {
          const key = `${emp.id}_${d}`;
          let row = byKey.get(key);
          if (!row) {
            row = await recalculerPresenceJour({ employeId: emp.id, dateStr: d });
          }
          if (row) {
            const info = empById.get(emp.id);
            allRows.push({
              ...row,
              nom: info.nom,
              prenom: info.prenom,
              matricule: info.matricule,
              poste: info.poste,
            });
          }
        }
      }

      const filtered = req.query.statut
        ? allRows.filter((r) => r.statut === req.query.statut)
        : allRows;

      const resume = {
        total: filtered.length,
        presents: filtered.filter((r) => r.statut === "present").length,
        retards: filtered.filter((r) => r.statut === "retard").length,
        absents: filtered.filter((r) => r.statut === "absent").length,
        feries: filtered.filter((r) => r.statut === "ferie").length,
        feries_travailles: filtered.filter((r) => r.statut === "ferie_travaille").length,
        repos: filtered.filter((r) => r.statut === "repos").length,
        justifies: filtered.filter((r) => r.statut === "justifie").length,
      };

      res.json({ du, au, resume, presences: filtered });
    } catch (error) {
      console.error("Erreur GET /presences :", error);
      res.status(500).json({ error: "Erreur de calcul des présences" });
    }
  },
);

// POST /api/presences/recalculer { date?, du?, au?, entreprise_id?, employe_id? }
router.post(
  "/presences/recalculer",
  requirePermission("gerer_presences", 2),
  async (req, res) => {
    try {
      const todayStr = getLocalDateParts(new Date().toISOString()).dateStr;
      const du = req.body.date || req.body.du || todayStr;
      const au = req.body.date || req.body.au || du;

      if (!DATE_RE.test(du) || !DATE_RE.test(au)) {
        return res
          .status(400)
          .json({ error: "Format de date invalide (YYYY-MM-DD)" });
      }
      const range = listDatesBetween(du, au, 31);
      if (!range || range.tooLarge) {
        return res.status(400).json({ error: "Plage de dates invalide (max 31 jours)" });
      }

      let empSql = "SELECT id FROM employes";
      const empArgs = [];
      const empConds = ["statut = 'actif'"];

      const sc = scopeWhere(req.user.scope);
      if (sc.clause) {
        empConds.push(sc.clause);
        empArgs.push(...sc.args);
      }

      if (req.body.entreprise_id) {
        const eid = oid(req.body.entreprise_id);
        if (!eid) return res.status(400).json({ error: "entreprise_id invalide" });
        empConds.push("entreprise_id = ?");
        empArgs.push(eid);
      }
      if (req.body.employe_id) {
        const empid = oid(req.body.employe_id);
        if (!empid) return res.status(400).json({ error: "employe_id invalide" });
        empConds.push("id = ?");
        empArgs.push(empid);
      }

      empSql += " WHERE " + empConds.join(" AND ");
      const resEmps = await getDB().execute({ sql: empSql, args: empArgs });

      let count = 0;
      for (const emp of resEmps.rows) {
        for (const d of range.dates) {
          await recalculerPresenceJour({ employeId: emp.id, dateStr: d });
          count++;
        }
      }

      res.json({ success: true, du, au, recalcules: count });
    } catch (error) {
      console.error("Erreur recalcul presences :", error);
      res.status(500).json({ error: "Erreur lors du recalcul" });
    }
  },
);

// PUT /api/presences/:employe_id/:date/justifier { motif, est_justifie? }
router.put(
  "/presences/:employe_id/:date/justifier",
  requirePermission("gerer_presences", 2),
  async (req, res) => {
    try {
      const employeId = oid(req.params.employe_id);
      const dateStr = req.params.date;

      if (!employeId)
        return res.status(400).json({ error: "employe_id invalide" });
      if (!DATE_RE.test(dateStr))
        return res.status(400).json({ error: "Format de date invalide (YYYY-MM-DD)" });

      const resEmp = await getDB().execute({
        sql: "SELECT id, entreprise_id, site_id FROM employes WHERE id = ?",
        args: [employeId],
      });
      const emp = resEmp.rows[0];
      if (!emp) return res.status(404).json({ error: "Employé introuvable" });

      if (!canSite(req.user.scope, emp.entreprise_id, emp.site_id)) {
        return res
          .status(403)
          .json({ error: "Cet employé est hors de votre périmètre" });
      }

      const estJustifie = req.body.est_justifie === false ? 0 : 1;
      const motif = estJustifie ? text(req.body.motif, 250) : null;
      if (estJustifie && !motif) {
        return res.status(400).json({ error: "motif requis pour justifier" });
      }

      // S'assurer que la ligne existe
      await recalculerPresenceJour({ employeId, dateStr });

      const now = new Date().toISOString();
      await getDB().execute({
        sql: `UPDATE presences_jour
              SET est_justifie = ?, motif_justification = ?, justifie_par = ?, justifie_le = ?
              WHERE employe_id = ? AND date = ?`,
        args: [
          estJustifie,
          motif,
          estJustifie ? req.user.id : null,
          estJustifie ? now : null,
          employeId,
          dateStr,
        ],
      });

      const updated = await recalculerPresenceJour({ employeId, dateStr });

      await logAction({
        utilisateurId: req.user.id,
        entrepriseId: emp.entreprise_id,
        action: estJustifie ? "justifier_presence" : "annuler_justification_presence",
        details: { employe_id: employeId, date: dateStr, motif },
        ip: req.ip,
      });

      res.json(updated);
    } catch (error) {
      console.error("Erreur justification :", error);
      res.status(500).json({ error: "Erreur lors de la justification" });
    }
  },
);

module.exports = router;
