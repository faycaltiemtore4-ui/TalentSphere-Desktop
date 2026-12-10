// ---------------------------------------------------------------
// routes/sites.js : les sites (agences) d'une entreprise
// ---------------------------------------------------------------
const express = require("express");
const { getDB, generateId } = require("../db");
const { oid, text, optText } = require("../utils");
const { logAction } = require("../services/logger");
const requirePermission = require("../middleware/permissions");
const { scopeWhere, canManageEntreprise } = require("../middleware/scope");

const router = express.Router();

// POST /api/sites  { entreprise_id, nom, adresse?, latitude?, longitude?, rayon_metres? }
router.post("/sites", requirePermission("gerer_sites", 2), async (req, res) => {
  try {
    const entrepriseId = oid(req.body.entreprise_id);
    const nom = text(req.body.nom, 120);
    const adresse = optText(req.body.adresse, 200);

    const latitude = req.body.latitude ? parseFloat(req.body.latitude) : null;
    const longitude = req.body.longitude ? parseFloat(req.body.longitude) : null;
    const rayonMetres = req.body.rayon_metres
      ? parseInt(req.body.rayon_metres)
      : 100;

    if (!entrepriseId)
      return res.status(400).json({ error: "entreprise_id invalide" });
    if (!nom)
      return res.status(400).json({ error: "nom requis (1 à 120 caractères)" });
    if (adresse === null)
      return res.status(400).json({ error: "adresse invalide" });

    // Créer un site engage toute l'entreprise : périmètre "entreprise" requis
    if (!canManageEntreprise(req.user.scope, entrepriseId)) {
      return res
        .status(403)
        .json({ error: "Cette entreprise est hors de votre périmètre" });
    }

    const checkEnt = await getDB().execute({
      sql: "SELECT id FROM entreprises WHERE id = ? AND statut = 'actif'",
      args: [entrepriseId],
    });
    if (!checkEnt.rows[0])
      return res
        .status(404)
        .json({ error: "entreprise introuvable ou archivée" });

    const id = generateId();
    const creeLe = new Date().toISOString();

    await getDB().execute({
      sql: `INSERT INTO sites (id, entreprise_id, nom, adresse, latitude, longitude, rayon_metres, statut, cree_le) 
            VALUES (?, ?, ?, ?, ?, ?, ?, 'actif', ?)`,
      args: [
        id,
        entrepriseId,
        nom,
        adresse || null,
        latitude,
        longitude,
        rayonMetres,
        creeLe,
      ],
    });

    await logAction({
      utilisateurId: req.user.id,
      entrepriseId,
      action: "create_site",
      details: { site_id: id, nom },
      ip: req.ip,
    });

    res.status(201).json({
      id,
      entreprise_id: entrepriseId,
      nom,
      adresse: adresse || null,
      latitude,
      longitude,
      rayon_metres: rayonMetres,
      statut: "actif",
      cree_le: creeLe,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Erreur d'écriture" });
  }
});

// GET /api/sites?entreprise_id=...&tous=1 : limité au périmètre (pour un site, la colonne est "id")
router.get("/sites", async (req, res) => {
  try {
    let sql = "SELECT * FROM sites";
    const args = [];
    const conditions = [];

    const sc = scopeWhere(req.user.scope, { ent: "entreprise_id", site: "id" });
    if (sc.clause) {
      conditions.push(sc.clause);
      args.push(...sc.args);
    }

    if (req.query.entreprise_id) {
      const id = oid(req.query.entreprise_id);
      if (!id) return res.status(400).json({ error: "entreprise_id invalide" });
      conditions.push("entreprise_id = ?");
      args.push(id);
    }

    if (!req.query.tous) {
      conditions.push("statut = 'actif'");
    }

    if (conditions.length > 0) {
      sql += " WHERE " + conditions.join(" AND ");
    }
    sql += " ORDER BY nom ASC";

    const result = await getDB().execute({ sql, args });
    res.json(result.rows);
  } catch (error) {
    res.status(500).json({ error: "Erreur de lecture" });
  }
});

// DELETE /api/sites/:id : ARCHIVE
router.delete(
  "/sites/:id",
  requirePermission("gerer_sites", 2),
  async (req, res) => {
    try {
      const id = oid(req.params.id);
      if (!id) return res.status(400).json({ error: "identifiant invalide" });

      const check = await getDB().execute({
        sql: "SELECT entreprise_id FROM sites WHERE id = ?",
        args: [id],
      });
      const site = check.rows[0];
      if (!site) return res.status(404).json({ error: "site introuvable" });

      if (!canManageEntreprise(req.user.scope, site.entreprise_id)) {
        return res
          .status(403)
          .json({ error: "Ce site est hors de votre périmètre" });
      }

      await getDB().execute({
        sql: "UPDATE sites SET statut = 'archive', archive_le = ? WHERE id = ?",
        args: [new Date().toISOString(), id],
      });

      await logAction({
        utilisateurId: req.user.id,
        entrepriseId: site.entreprise_id,
        action: "archive_site",
        details: { site_id: id },
        ip: req.ip,
      });

      res.json({ success: true, statut: "archive" });
    } catch (error) {
      res.status(500).json({ error: "Erreur d'écriture" });
    }
  },
);

module.exports = router;
