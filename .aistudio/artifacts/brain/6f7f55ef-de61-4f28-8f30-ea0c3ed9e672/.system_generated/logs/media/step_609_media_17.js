// routes/joursFeries.js
const express = require("express");
const { getDB, generateId } = require("../db");
const { oid, text } = require("../utils");
const requirePermission = require("../middleware/permissions");
const {
  scopeWhere,
  canEntreprise,
  canManageEntreprise,
  canSite,
} = require("../middleware/scope");
const { getJoursFeriesBurkina } = require("../services/joursFeries");
const { logAction } = require("../services/logger");

const router = express.Router();
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function targetEntreprise(req, raw) {
  const asked = oid(raw);
  if (asked) return asked;
  const ids = req.user.scope?.entrepriseIds;
  return ids && ids.length === 1 ? ids[0] : null;
}

// GET /api/jours-feries?entreprise_id=...&annee=2026&site_id=...
router.get("/jours-feries", async (req, res) => {
  try {
    let sql = "SELECT * FROM jours_feries";
    const args = [];
    const conditions = [];

    const sc = scopeWhere(req.user.scope, { ent: "entreprise_id", site: null });
    if (sc.clause) {
      conditions.push(sc.clause);
      args.push(...sc.args);
    }

    if (req.query.entreprise_id) {
      const entId = oid(req.query.entreprise_id);
      if (!entId)
        return res.status(400).json({ error: "entreprise_id invalide" });
      conditions.push("entreprise_id = ?");
      args.push(entId);
    }

    if (req.query.site_id) {
      const siteId = oid(req.query.site_id);
      if (!siteId) return res.status(400).json({ error: "site_id invalide" });
      conditions.push("(site_id IS NULL OR site_id = ?)");
      args.push(siteId);
    } else if (req.user.scope?.siteIds) {
      const marks = req.user.scope.siteIds.map(() => "?").join(",");
      conditions.push(`(site_id IS NULL OR site_id IN (${marks}))`);
      args.push(...req.user.scope.siteIds);
    }

    if (req.query.annee) {
      const annee = String(req.query.annee).trim();
      if (!/^\d{4}$/.test(annee))
        return res.status(400).json({ error: "annee invalide (YYYY)" });
      conditions.push("date LIKE ?");
      args.push(`${annee}-%`);
    }

    if (conditions.length) sql += " WHERE " + conditions.join(" AND ");
    sql += " ORDER BY date ASC";

    const result = await getDB().execute({ sql, args });
    res.json(result.rows);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Erreur de lecture des jours fériés" });
  }
});

// POST /api/jours-feries { entreprise_id?, site_id?, date: 'YYYY-MM-DD', nom, recurrent? }
router.post(
  "/jours-feries",
  requirePermission("gerer_jours_feries", 2),
  async (req, res) => {
    try {
      const entreprise_id = targetEntreprise(req, req.body.entreprise_id);
      const date = text(req.body.date, 10);
      const nom = text(req.body.nom, 120);
      const recurrent = req.body.recurrent ? 1 : 0;

      if (!entreprise_id || !date || !nom) {
        return res
          .status(400)
          .json({ error: "entreprise_id, date (YYYY-MM-DD) et nom requis" });
      }
      if (!DATE_RE.test(date) || isNaN(new Date(`${date}T00:00:00Z`))) {
        return res.status(400).json({ error: "Format de date invalide (YYYY-MM-DD)" });
      }
      if (!canEntreprise(req.user.scope, entreprise_id)) {
        return res
          .status(403)
          .json({ error: "Cette entreprise est hors de votre périmètre" });
      }

      let site_id = null;
      if (req.body.site_id) {
        site_id = oid(req.body.site_id);
        if (!site_id) return res.status(400).json({ error: "site_id invalide" });
        const resSite = await getDB().execute({
          sql: "SELECT entreprise_id, statut FROM sites WHERE id = ?",
          args: [site_id],
        });
        const site = resSite.rows[0];
        if (!site || site.statut !== "actif")
          return res.status(404).json({ error: "Site introuvable ou archivé" });
        if (String(site.entreprise_id) !== String(entreprise_id))
          return res.status(409).json({ error: "Site d'une autre entreprise" });
        if (!canSite(req.user.scope, entreprise_id, site_id))
          return res.status(403).json({ error: "Site hors de votre périmètre" });
      } else if (!canManageEntreprise(req.user.scope, entreprise_id)) {
        return res.status(403).json({
          error: "Un compte limité aux sites doit préciser site_id",
        });
      }

      const id = generateId();
      const creeLe = new Date().toISOString();

      await getDB().execute({
        sql: `INSERT INTO jours_feries (id, entreprise_id, site_id, date, nom, recurrent, cree_le)
              VALUES (?, ?, ?, ?, ?, ?, ?)`,
        args: [id, entreprise_id, site_id, date, nom, recurrent, creeLe],
      });

      await logAction({
        utilisateurId: req.user.id,
        entrepriseId: entreprise_id,
        action: "create_jour_ferie",
        details: { id, date, nom, site_id },
        ip: req.ip,
      });

      res.status(201).json({
        id,
        entreprise_id,
        site_id,
        date,
        nom,
        recurrent,
        cree_le: creeLe,
      });
    } catch (error) {
      if (error.message && error.message.includes("UNIQUE constraint failed")) {
        return res
          .status(409)
          .json({ error: "Un jour férié existe déjà à cette date" });
      }
      console.error(error);
      res.status(500).json({ error: "Erreur d'écriture" });
    }
  },
);

// POST /api/jours-feries/generer { entreprise_id?, annee }
router.post(
  "/jours-feries/generer",
  requirePermission("gerer_jours_feries", 2),
  async (req, res) => {
    try {
      const entreprise_id = targetEntreprise(req, req.body.entreprise_id);
      const annee = parseInt(req.body.annee, 10) || new Date().getFullYear();

      if (!entreprise_id)
        return res.status(400).json({ error: "entreprise_id requis" });
      if (annee < 2000 || annee > 2100)
        return res.status(400).json({ error: "Année invalide" });

      if (!canManageEntreprise(req.user.scope, entreprise_id)) {
        return res
          .status(403)
          .json({ error: "Cette entreprise est hors de votre périmètre" });
      }

      const feries = getJoursFeriesBurkina(annee);
      let ajoutes = 0;
      for (const f of feries) {
        const r = await getDB().execute({
          sql: `INSERT OR IGNORE INTO jours_feries (id, entreprise_id, site_id, date, nom, recurrent, cree_le)
                VALUES (?, ?, NULL, ?, ?, 0, ?)`,
          args: [generateId(), entreprise_id, f.date, f.nom, new Date().toISOString()],
        });
        ajoutes += r.rowsAffected || 0;
      }

      res.status(201).json({
        success: true,
        annee,
        total_fetes: feries.length,
        ajoutes,
      });
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: "Erreur lors de la génération" });
    }
  },
);

// DELETE /api/jours-feries/:id
router.delete(
  "/jours-feries/:id",
  requirePermission("gerer_jours_feries", 2),
  async (req, res) => {
    try {
      const id = oid(req.params.id);
      if (!id) return res.status(400).json({ error: "identifiant invalide" });

      const check = await getDB().execute({
        sql: "SELECT entreprise_id, site_id, date, nom FROM jours_feries WHERE id = ?",
        args: [id],
      });
      const jf = check.rows[0];
      if (!jf) return res.status(404).json({ error: "Jour férié introuvable" });

      if (jf.site_id) {
        if (!canSite(req.user.scope, jf.entreprise_id, jf.site_id)) {
          return res
            .status(403)
            .json({ error: "Ce jour férié est hors de votre périmètre" });
        }
      } else if (!canManageEntreprise(req.user.scope, jf.entreprise_id)) {
        return res
          .status(403)
          .json({ error: "Ce jour férié est hors de votre périmètre" });
      }

      await getDB().execute({
        sql: "DELETE FROM jours_feries WHERE id = ?",
        args: [id],
      });

      await logAction({
        utilisateurId: req.user.id,
        entrepriseId: jf.entreprise_id,
        action: "delete_jour_ferie",
        details: { id, date: jf.date, nom: jf.nom },
        ip: req.ip,
      });

      res.json({ success: true });
    } catch (error) {
      res.status(500).json({ error: "Erreur de suppression" });
    }
  },
);

module.exports = router;
