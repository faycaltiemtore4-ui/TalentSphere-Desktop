// routes/departements.js
const express = require("express");
const { getDB, generateId } = require("../db");
const { text, oid } = require("../utils");
const requirePermission = require("../middleware/permissions");
const { scopeWhere, canSite } = require("../middleware/scope");

const router = express.Router();

// Créer un département
router.post(
  "/departements",
  requirePermission("gerer_departements", 2),
  async (req, res) => {
    try {
      const site_id = oid(req.body.site_id);
      const nom = text(req.body.nom);

      if (!site_id) return res.status(400).json({ error: "ID site invalide" });
      if (!nom)
        return res
          .status(400)
          .json({ error: "Le nom du département est obligatoire" });

      const checkSite = await getDB().execute({
        sql: "SELECT entreprise_id FROM sites WHERE id = ?",
        args: [site_id],
      });
      const site = checkSite.rows[0];
      if (!site) return res.status(404).json({ error: "Site non trouvé" });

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

// Lister les départements d'un site
router.get("/departements", async (req, res) => {
  try {
    const site_id = oid(req.query.site_id);
    if (!site_id) return res.status(400).json({ error: "ID site manquant" });

    let sql = "SELECT * FROM departements WHERE site_id = ?";
    const args = [site_id];

    const sc = scopeWhere(req.user.scope);
    if (sc.clause) {
      sql += " AND " + sc.clause;
      args.push(...sc.args);
    }

    const result = await getDB().execute({ sql, args });
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Erreur de lecture" });
  }
});

module.exports = router;
