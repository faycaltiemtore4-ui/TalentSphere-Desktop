// ---------------------------------------------------------------
// routes/pointages.js : lecture des pointages (avec filtres)
// ---------------------------------------------------------------
const express = require("express");
const { getDB } = require("../db");
const { oid, paging } = require("../utils");
const requirePermission = require("../middleware/permissions");
const { scopeWhere } = require("../middleware/scope");

const router = express.Router();

// GET /api/pointages?entreprise_id=&site_id=&employe_id=&serial=&resultat=&du=&au=&limit=100&skip=0
router.get(
  "/pointages",
  requirePermission("voir_pointages"),
  async (req, res) => {
    try {
      let sql = "SELECT * FROM pointages";
      const args = [];
      const conditions = [];

      // Périmètre imposé par le serveur (entreprises et sites autorisés)
      const sc = scopeWhere(req.user.scope);
      if (sc.clause) {
        conditions.push(sc.clause);
        args.push(...sc.args);
      }

      // Filtres de l'URL : ils s'AJOUTENT au périmètre, ils ne peuvent que le réduire
      for (const champ of ["entreprise_id", "site_id", "employe_id"]) {
        if (req.query[champ]) {
          const id = oid(req.query[champ]);
          if (!id) return res.status(400).json({ error: `${champ} invalide` });
          conditions.push(`${champ} = ?`);
          args.push(id);
        }
      }

      if (req.query.serial) {
        conditions.push("serial_pointeuse = ?");
        args.push(req.query.serial);
      }

      if (req.query.resultat) {
        if (!["accepte", "refuse", "inconnu"].includes(req.query.resultat)) {
          return res
            .status(400)
            .json({ error: "resultat : 'accepte', 'refuse' ou 'inconnu'" });
        }
        conditions.push("resultat = ?");
        args.push(req.query.resultat);
      }

      if (req.query.du) {
        const d = new Date(req.query.du);
        if (isNaN(d)) return res.status(400).json({ error: "du invalide" });
        conditions.push("date >= ?");
        args.push(d.toISOString());
      }
      if (req.query.au) {
        const rawAu = String(req.query.au).trim();
        const isDateOnly = /^\d{4}-\d{2}-\d{2}$/.test(rawAu);
        const d = new Date(isDateOnly ? `${rawAu}T23:59:59.999Z` : rawAu);
        if (isNaN(d)) return res.status(400).json({ error: "au invalide" });
        conditions.push("date <= ?");
        args.push(d.toISOString());
      }

      if (conditions.length > 0) {
        sql += " WHERE " + conditions.join(" AND ");
      }
      sql += " ORDER BY date DESC";

      const { limit, skip } = paging(req.query);
      sql += " LIMIT ? OFFSET ?";
      args.push(limit, skip);

      const result = await getDB().execute({ sql, args });
      res.json(result.rows);
    } catch (error) {
      console.error("Erreur API pointages:", error);
      res.status(500).json({ error: "Erreur de lecture" });
    }
  },
);

module.exports = router;
