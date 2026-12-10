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
      const tolerance_retard_min = Math.max(
        parseInt(req.body.tolerance_retard_min) || 15,
        0,
      );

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
        sql: `INSERT INTO horaires (id, entreprise_id, nom, heure_debut, heure_fin, pause_debut, pause_fin, jours_semaine, tolerance_retard_min, statut, cree_le) 
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'actif', ?)`,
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

      const result = await getDB().execute({
        sql: "SELECT * FROM horaires WHERE entreprise_id = ? AND statut = 'actif'",
        args: [entreprise_id],
      });
      res.json(result.rows);
    } catch (error) {
      res.status(500).json({ error: "Erreur de lecture" });
    }
  },
);

module.exports = router;
