// routes/horaires.js
// Les horaires forment un catalogue partagé par toute l'entreprise (sans site ni département).
const express = require("express");
const { getDB, generateId } = require("../db");
const { oid, text } = require("../utils");
const requirePermission = require("../middleware/permissions");
const { canEntreprise } = require("../middleware/scope");

const router = express.Router();

const HEURE_RE = /^([01]\d|2[0-3]):[0-5]\d$/; // "08:00"
const JOURS_RE = /^[1-7](,[1-7])*$/; // "1,2,3,4,5" (1 = lundi, 7 = dimanche)

// Entreprise visée : celle de la requête, sinon l'unique entreprise de l'utilisateur
function targetEntreprise(req, raw) {
  const asked = oid(raw);
  if (asked) return asked;
  const ids = req.user.scope.entrepriseIds;
  return ids && ids.length === 1 ? ids[0] : null;
}

// POST /api/horaires
router.post(
  "/horaires",
  requirePermission("gerer_horaires", 2),
  async (req, res) => {
    try {
      const entreprise_id = targetEntreprise(req, req.body.entreprise_id);
      const nom = text(req.body.nom, 80);
      const heure_debut = text(req.body.heure_debut, 5);
      const heure_fin = text(req.body.heure_fin, 5);
      const pause_debut = text(req.body.pause_debut, 5) || null;
      const pause_fin = text(req.body.pause_fin, 5) || null;
      const jours_semaine = text(req.body.jours_semaine, 20);
      const rawTolRetard = req.body.tolerance_retard_min;
      const tolerance_retard_min =
        rawTolRetard !== undefined && rawTolRetard !== null && rawTolRetard !== ""
          ? Math.max(parseInt(rawTolRetard, 10) || 0, 0)
          : 15;
      const rawTolDepart = req.body.tolerance_depart_min;
      const tolerance_depart_min =
        rawTolDepart !== undefined && rawTolDepart !== null && rawTolDepart !== ""
          ? Math.max(parseInt(rawTolDepart, 10) || 0, 0)
          : 15;

      if (!entreprise_id || !nom || !heure_debut || !heure_fin || !jours_semaine) {
        return res.status(400).json({ error: "Champs obligatoires manquants" });
      }
      if (!canEntreprise(req.user.scope, entreprise_id)) {
        return res
          .status(403)
          .json({ error: "Cette entreprise est hors de votre périmètre" });
      }
      if (!HEURE_RE.test(heure_debut) || !HEURE_RE.test(heure_fin)) {
        return res
          .status(400)
          .json({ error: "Heures invalides (format HH:MM, ex. 08:00)" });
      }
      if (
        (pause_debut && !HEURE_RE.test(pause_debut)) ||
        (pause_fin && !HEURE_RE.test(pause_fin))
      ) {
        return res.status(400).json({ error: "Heures de pause invalides" });
      }
      if (!JOURS_RE.test(jours_semaine)) {
        return res
          .status(400)
          .json({ error: "jours_semaine invalide (ex. 1,2,3,4,5)" });
      }

      const id = generateId();
      await getDB().execute({
        sql: `INSERT INTO horaires (id, entreprise_id, nom, heure_debut, heure_fin, pause_debut, pause_fin, jours_semaine, tolerance_retard_min, tolerance_depart_min, statut, cree_le) 
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'actif', ?)`,
        args: [
          id,
          entreprise_id,
          nom,
          heure_debut,
          heure_fin,
          pause_debut,
          pause_fin,
          jours_semaine,
          tolerance_retard_min,
          tolerance_depart_min,
          new Date().toISOString(),
        ],
      });

      res.status(201).json({ success: true, id, nom });
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: "Erreur d'écriture" });
    }
  },
);

// GET /api/horaires?entreprise_id=... : le catalogue de l'entreprise (visible par tous ses sites)
router.get(
  "/horaires",
  requirePermission("gerer_horaires", 1),
  async (req, res) => {
    try {
      const entreprise_id = targetEntreprise(req, req.query.entreprise_id);
      if (!entreprise_id)
        return res.status(400).json({ error: "entreprise_id requis" });
      if (!canEntreprise(req.user.scope, entreprise_id)) {
        return res
          .status(403)
          .json({ error: "Cette entreprise est hors de votre périmètre" });
      }

      const sql = req.query.tous
        ? "SELECT * FROM horaires WHERE entreprise_id = ? ORDER BY nom ASC"
        : "SELECT * FROM horaires WHERE entreprise_id = ? AND statut = 'actif' ORDER BY nom ASC";

      const result = await getDB().execute({
        sql,
        args: [entreprise_id],
      });
      res.json(result.rows);
    } catch (error) {
      res.status(500).json({ error: "Erreur de lecture" });
    }
  },
);

// PUT /api/horaires/:id
router.put(
  "/horaires/:id",
  requirePermission("gerer_horaires", 2),
  async (req, res) => {
    try {
      const id = oid(req.params.id);
      if (!id) return res.status(400).json({ error: "identifiant invalide" });

      const check = await getDB().execute({
        sql: "SELECT * FROM horaires WHERE id = ?",
        args: [id],
      });
      const h = check.rows[0];
      if (!h) return res.status(404).json({ error: "Horaire introuvable" });

      if (!canEntreprise(req.user.scope, h.entreprise_id)) {
        return res
          .status(403)
          .json({ error: "Cette entreprise est hors de votre périmètre" });
      }

      const setClauses = [];
      const args = [];

      if (req.body.nom !== undefined) {
        const v = text(req.body.nom, 80);
        if (!v) return res.status(400).json({ error: "nom invalide" });
        setClauses.push("nom = ?");
        args.push(v);
      }
      for (const champ of ["heure_debut", "heure_fin"]) {
        if (req.body[champ] !== undefined) {
          const v = text(req.body[champ], 5);
          if (!v || !HEURE_RE.test(v))
            return res.status(400).json({ error: `${champ} invalide (HH:MM)` });
          setClauses.push(`${champ} = ?`);
          args.push(v);
        }
      }
      for (const champ of ["pause_debut", "pause_fin"]) {
        if (req.body[champ] !== undefined) {
          if (req.body[champ] === null || req.body[champ] === "") {
            setClauses.push(`${champ} = ?`);
            args.push(null);
          } else {
            const v = text(req.body[champ], 5);
            if (!v || !HEURE_RE.test(v))
              return res.status(400).json({ error: `${champ} invalide (HH:MM)` });
            setClauses.push(`${champ} = ?`);
            args.push(v);
          }
        }
      }
      if (req.body.jours_semaine !== undefined) {
        const v = text(req.body.jours_semaine, 20);
        if (!v || !JOURS_RE.test(v))
          return res.status(400).json({ error: "jours_semaine invalide" });
        setClauses.push("jours_semaine = ?");
        args.push(v);
      }
      for (const champ of ["tolerance_retard_min", "tolerance_depart_min"]) {
        if (req.body[champ] !== undefined) {
          const n = parseInt(req.body[champ], 10);
          if (!Number.isFinite(n) || n < 0)
            return res.status(400).json({ error: `${champ} invalide` });
          setClauses.push(`${champ} = ?`);
          args.push(n);
        }
      }
      if (req.body.statut !== undefined) {
        if (!["actif", "archive"].includes(req.body.statut))
          return res.status(400).json({ error: "statut : 'actif' ou 'archive'" });
        setClauses.push("statut = ?");
        args.push(req.body.statut);
      }

      if (!setClauses.length)
        return res.status(400).json({ error: "rien à modifier" });

      args.push(id);
      await getDB().execute({
        sql: `UPDATE horaires SET ${setClauses.join(", ")} WHERE id = ?`,
        args,
      });

      const updated = await getDB().execute({
        sql: "SELECT * FROM horaires WHERE id = ?",
        args: [id],
      });
      res.json(updated.rows[0]);
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: "Erreur d'écriture" });
    }
  },
);

// DELETE /api/horaires/:id (archivage)
router.delete(
  "/horaires/:id",
  requirePermission("gerer_horaires", 2),
  async (req, res) => {
    try {
      const id = oid(req.params.id);
      if (!id) return res.status(400).json({ error: "identifiant invalide" });

      const check = await getDB().execute({
        sql: "SELECT entreprise_id FROM horaires WHERE id = ?",
        args: [id],
      });
      const h = check.rows[0];
      if (!h) return res.status(404).json({ error: "Horaire introuvable" });

      if (!canEntreprise(req.user.scope, h.entreprise_id)) {
        return res
          .status(403)
          .json({ error: "Cette entreprise est hors de votre périmètre" });
      }

      await getDB().execute({
        sql: "UPDATE horaires SET statut = 'archive' WHERE id = ?",
        args: [id],
      });
      res.json({ success: true, statut: "archive" });
    } catch (error) {
      res.status(500).json({ error: "Erreur d'écriture" });
    }
  },
);

module.exports = router;
