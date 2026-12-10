const express = require("express");
const { getDB, generateId } = require("../db");
const { oid, text, optText } = require("../utils");
const { getJoursFeriesBurkina } = require("../services/joursFeries");
const { logAction } = require("../services/logger");
const requirePermission = require("../middleware/permissions");
const {
  scopeWhere,
  canEntreprise,
  canManageEntreprise,
} = require("../middleware/scope");

const router = express.Router();

// POST /api/entreprises : droit sensible "creer_entreprise" (Superadmin, ou délégué)
router.post(
  "/entreprises",
  requirePermission("creer_entreprise", 2),
  async (req, res) => {
    try {
      const nom = text(req.body.nom, 120);
      if (!nom)
        return res
          .status(400)
          .json({ error: "nom requis (1 à 120 caractères)" });

      const adresse = optText(req.body.adresse, 200);
      const contact = optText(req.body.contact, 120);
      const fuseau = optText(req.body.fuseau, 60);
      const telephone = optText(req.body.telephone, 30);

      if (
        adresse === null ||
        contact === null ||
        fuseau === null ||
        telephone === null
      ) {
        return res
          .status(400)
          .json({ error: "adresse, contact, fuseau ou telephone invalide" });
      }

      const id = generateId();
      const creeLe = new Date().toISOString();

      await getDB().execute({
        sql: `INSERT INTO entreprises (id, nom, adresse, contact, telephone, fuseau, statut, cree_le) 
            VALUES (?, ?, ?, ?, ?, ?, 'actif', ?)`,
        args: [
          id,
          nom,
          adresse || null,
          contact || null,
          telephone || null,
          fuseau || "Africa/Ouagadougou",
          creeLe,
        ],
      });

      // Un technicien qui crée une entreprise en reçoit automatiquement la charge
      if (req.user.role === "technicien") {
        await getDB().execute({
          sql: "INSERT OR IGNORE INTO utilisateur_entreprises (utilisateur_id, entreprise_id) VALUES (?, ?)",
          args: [req.user.id, id],
        });
      }

      // Jours fériés du Burkina Faso (année en cours et suivante)
      const anneeActuelle = new Date().getFullYear();
      for (const annee of [anneeActuelle, anneeActuelle + 1]) {
        for (const ferie of getJoursFeriesBurkina(annee)) {
          try {
            await getDB().execute({
              sql: `INSERT OR IGNORE INTO jours_feries (id, entreprise_id, date, nom, recurrent, cree_le) 
                    VALUES (?, ?, ?, ?, 0, ?)`,
              args: [
                generateId(),
                id,
                ferie.date,
                ferie.nom,
                new Date().toISOString(),
              ],
            });
          } catch (err) {
            console.error(
              `Erreur insertion jour férié ${ferie.date}:`,
              err.message,
            );
          }
        }
      }

      await logAction({
        utilisateurId: req.user.id,
        entrepriseId: id,
        action: "create_entreprise",
        details: { nom, adresse, telephone },
        ip: req.ip,
      });

      res.status(201).json({
        id,
        nom,
        adresse: adresse || null,
        contact: contact || null,
        telephone: telephone || null,
        fuseau: fuseau || "Africa/Ouagadougou",
        statut: "actif",
        cree_le: creeLe,
      });
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: "Erreur d'écriture" });
    }
  },
);

// GET /api/entreprises : limité au périmètre (superadmin : toutes)
router.get(
  "/entreprises",
  requirePermission("gerer_entreprises", 1),
  async (req, res) => {
    try {
      let sql = "SELECT * FROM entreprises";
      const args = [];
      const conditions = [];

      if (!req.query.tous) conditions.push("statut = 'actif'");

      const sc = scopeWhere(req.user.scope, { ent: "id", site: null });
      if (sc.clause) {
        conditions.push(sc.clause);
        args.push(...sc.args);
      }

      if (conditions.length) sql += " WHERE " + conditions.join(" AND ");
      sql += " ORDER BY nom ASC";

      const result = await getDB().execute({ sql, args });
      res.json(result.rows);
    } catch (error) {
      res.status(500).json({ error: "Erreur de lecture" });
    }
  },
);

// GET /api/entreprises/:id
router.get(
  "/entreprises/:id",
  requirePermission("gerer_entreprises", 1),
  async (req, res) => {
    try {
      const id = oid(req.params.id);
      if (!id) return res.status(400).json({ error: "identifiant invalide" });
      if (!canEntreprise(req.user.scope, id)) {
        return res
          .status(403)
          .json({ error: "Cette entreprise est hors de votre périmètre" });
      }

      const result = await getDB().execute({
        sql: "SELECT * FROM entreprises WHERE id = ?",
        args: [id],
      });
      const e = result.rows[0];
      if (!e) return res.status(404).json({ error: "entreprise introuvable" });

      const resSites = await getDB().execute({
        sql: "SELECT COUNT(*) as count FROM sites WHERE entreprise_id = ? AND statut = 'actif'",
        args: [id],
      });
      const resEmployes = await getDB().execute({
        sql: "SELECT COUNT(*) as count FROM employes WHERE entreprise_id = ? AND statut = 'actif'",
        args: [id],
      });
      const resPointeuses = await getDB().execute({
        sql: "SELECT COUNT(*) as count FROM pointeuses WHERE entreprise_id = ?",
        args: [id],
      });

      res.json({
        ...e,
        compteurs: {
          sites: resSites.rows[0].count,
          employes: resEmployes.rows[0].count,
          pointeuses: resPointeuses.rows[0].count,
        },
      });
    } catch (error) {
      res.status(500).json({ error: "Erreur de lecture" });
    }
  },
);

// PUT /api/entreprises/:id
router.put(
  "/entreprises/:id",
  requirePermission("gerer_entreprises", 2),
  async (req, res) => {
    try {
      const id = oid(req.params.id);
      if (!id) return res.status(400).json({ error: "identifiant invalide" });
      if (!canManageEntreprise(req.user.scope, id)) {
        return res
          .status(403)
          .json({ error: "Cette entreprise est hors de votre périmètre" });
      }

      const check = await getDB().execute({
        sql: "SELECT id FROM entreprises WHERE id = ?",
        args: [id],
      });
      if (!check.rows[0])
        return res.status(404).json({ error: "entreprise introuvable" });

      const setClauses = [];
      const args = [];

      if (req.body.nom !== undefined) {
        const v = text(req.body.nom, 120);
        if (!v) return res.status(400).json({ error: "nom invalide" });
        setClauses.push("nom = ?");
        args.push(v);
      }

      for (const [champ, max] of [
        ["adresse", 200],
        ["contact", 120],
        ["fuseau", 60],
        ["telephone", 30],
      ]) {
        if (req.body[champ] !== undefined) {
          const v = optText(req.body[champ], max);
          if (v === null)
            return res.status(400).json({ error: `${champ} invalide` });
          setClauses.push(`${champ} = ?`);
          args.push(v || null);
        }
      }

      if (req.body.statut !== undefined) {
        if (!["actif", "archive"].includes(req.body.statut))
          return res
            .status(400)
            .json({ error: "statut : 'actif' ou 'archive'" });
        setClauses.push("statut = ?");
        args.push(req.body.statut);
      }

      if (!setClauses.length)
        return res.status(400).json({ error: "rien à modifier" });

      setClauses.push("modifie_le = ?");
      args.push(new Date().toISOString());
      args.push(id);

      await getDB().execute({
        sql: `UPDATE entreprises SET ${setClauses.join(", ")} WHERE id = ?`,
        args,
      });

      await logAction({
        utilisateurId: req.user.id,
        entrepriseId: id,
        action: "update_entreprise",
        details: { champs: Object.keys(req.body) },
        ip: req.ip,
      });

      const result = await getDB().execute({
        sql: "SELECT * FROM entreprises WHERE id = ?",
        args: [id],
      });
      res.json(result.rows[0]);
    } catch (error) {
      res.status(500).json({ error: "Erreur d'écriture" });
    }
  },
);

// DELETE /api/entreprises/:id : ARCHIVE
router.delete(
  "/entreprises/:id",
  requirePermission("gerer_entreprises", 2),
  async (req, res) => {
    try {
      const id = oid(req.params.id);
      if (!id) return res.status(400).json({ error: "identifiant invalide" });
      if (!canManageEntreprise(req.user.scope, id)) {
        return res
          .status(403)
          .json({ error: "Cette entreprise est hors de votre périmètre" });
      }

      const result = await getDB().execute({
        sql: "UPDATE entreprises SET statut = 'archive', archive_le = ? WHERE id = ?",
        args: [new Date().toISOString(), id],
      });

      if (result.rowsAffected === 0)
        return res.status(404).json({ error: "entreprise introuvable" });

      await logAction({
        utilisateurId: req.user.id,
        entrepriseId: id,
        action: "archive_entreprise",
        ip: req.ip,
      });

      res.json({ success: true, statut: "archive" });
    } catch (error) {
      res.status(500).json({ error: "Erreur d'écriture" });
    }
  },
);

module.exports = router;
