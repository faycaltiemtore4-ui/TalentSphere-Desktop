// routes/departements.js
const express = require("express");
const { getDB, generateId } = require("../db");
const { text, oid } = require("../utils");
const requirePermission = require("../middleware/permissions");
const { scopeWhere, canSite } = require("../middleware/scope");
const { logAction } = require("../services/logger");

const router = express.Router();

// Créer un département
router.post(
  "/departements",
  requirePermission("gerer_departements", 2),
  async (req, res) => {
    try {
      const site_id = oid(req.body.site_id);
      const nom = text(req.body.nom, 120);

      if (!site_id) return res.status(400).json({ error: "ID site invalide" });
      if (!nom)
        return res
          .status(400)
          .json({ error: "Le nom du département est obligatoire" });

      const checkSite = await getDB().execute({
        sql: "SELECT entreprise_id, statut FROM sites WHERE id = ?",
        args: [site_id],
      });
      const site = checkSite.rows[0];
      if (!site || site.statut !== "actif")
        return res.status(404).json({ error: "Site non trouvé ou archivé" });

      if (!canSite(req.user.scope, site.entreprise_id, site_id)) {
        return res
          .status(403)
          .json({ error: "Ce site est hors de votre périmètre" });
      }

      const id = generateId();
      const dateCreation = new Date().toISOString();

      await getDB().execute({
        sql: `INSERT INTO departements (id, site_id, entreprise_id, nom, statut, date_creation) 
            VALUES (?, ?, ?, ?, 'actif', ?)`,
        args: [id, site_id, site.entreprise_id, nom, dateCreation],
      });

      await logAction({
        utilisateurId: req.user.id,
        entrepriseId: site.entreprise_id,
        action: "create_departement",
        details: { id, site_id, nom },
        ip: req.ip,
      });

      res.status(201).json({
        success: true,
        id,
        departement: {
          id,
          site_id,
          entreprise_id: site.entreprise_id,
          nom,
          statut: "actif",
          date_creation: dateCreation,
        },
      });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: "Erreur d'écriture" });
    }
  },
);

// Lister les départements (par site_id ou entreprise_id, filtré par périmètre)
router.get("/departements", async (req, res) => {
  try {
    let sql = "SELECT * FROM departements";
    const args = [];
    const conditions = [];

    const sc = scopeWhere(req.user.scope);
    if (sc.clause) {
      conditions.push(sc.clause);
      args.push(...sc.args);
    }

    if (req.query.site_id) {
      const site_id = oid(req.query.site_id);
      if (!site_id) return res.status(400).json({ error: "ID site invalide" });
      conditions.push("site_id = ?");
      args.push(site_id);
    }

    if (req.query.entreprise_id) {
      const ent_id = oid(req.query.entreprise_id);
      if (!ent_id) return res.status(400).json({ error: "entreprise_id invalide" });
      conditions.push("entreprise_id = ?");
      args.push(ent_id);
    }

    if (!req.query.tous) {
      conditions.push("statut = 'actif'");
    }

    if (conditions.length) sql += " WHERE " + conditions.join(" AND ");
    sql += " ORDER BY nom ASC";

    const result = await getDB().execute({ sql, args });
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Erreur de lecture" });
  }
});

// PUT /api/departements/:id
router.put(
  "/departements/:id",
  requirePermission("gerer_departements", 2),
  async (req, res) => {
    try {
      const id = oid(req.params.id);
      if (!id) return res.status(400).json({ error: "identifiant invalide" });

      const check = await getDB().execute({
        sql: "SELECT * FROM departements WHERE id = ?",
        args: [id],
      });
      const dept = check.rows[0];
      if (!dept) return res.status(404).json({ error: "Département introuvable" });

      if (!canSite(req.user.scope, dept.entreprise_id, dept.site_id)) {
        return res
          .status(403)
          .json({ error: "Ce département est hors de votre périmètre" });
      }

      const setClauses = [];
      const args = [];

      if (req.body.nom !== undefined) {
        const v = text(req.body.nom, 120);
        if (!v) return res.status(400).json({ error: "nom invalide" });
        setClauses.push("nom = ?");
        args.push(v);
      }

      if (req.body.statut !== undefined) {
        if (!["actif", "archive"].includes(req.body.statut))
          return res.status(400).json({ error: "statut : 'actif' ou 'archive'" });
        setClauses.push("statut = ?");
        args.push(req.body.statut);
      }

      if (!setClauses.length)
        return res.status(400).json({ error: "rien à modifier" });

      setClauses.push("modifie_le = ?");
      args.push(new Date().toISOString());
      args.push(id);

      await getDB().execute({
        sql: `UPDATE departements SET ${setClauses.join(", ")} WHERE id = ?`,
        args,
      });

      const updated = await getDB().execute({
        sql: "SELECT * FROM departements WHERE id = ?",
        args: [id],
      });
      res.json(updated.rows[0]);
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: "Erreur d'écriture" });
    }
  },
);

// DELETE /api/departements/:id (archivage)
router.delete(
  "/departements/:id",
  requirePermission("gerer_departements", 2),
  async (req, res) => {
    try {
      const id = oid(req.params.id);
      if (!id) return res.status(400).json({ error: "identifiant invalide" });

      const check = await getDB().execute({
        sql: "SELECT entreprise_id, site_id FROM departements WHERE id = ?",
        args: [id],
      });
      const dept = check.rows[0];
      if (!dept) return res.status(404).json({ error: "Département introuvable" });

      if (!canSite(req.user.scope, dept.entreprise_id, dept.site_id)) {
        return res
          .status(403)
          .json({ error: "Ce département est hors de votre périmètre" });
      }

      await getDB().execute({
        sql: "UPDATE departements SET statut = 'archive', archive_le = ? WHERE id = ?",
        args: [new Date().toISOString(), id],
      });

      res.json({ success: true, statut: "archive" });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: "Erreur d'écriture" });
    }
  },
);

module.exports = router;
