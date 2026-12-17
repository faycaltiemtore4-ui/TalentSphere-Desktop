// routes/pointeuses.js
const express = require("express");
const router = express.Router();
const { getDB, generateId } = require("../db");
const { oid, text } = require("../utils");
const { logAction } = require("../services/logger");
const requirePermission = require("../middleware/permissions");
const { scopeWhere, canSite } = require("../middleware/scope");

// "En ligne" = signe de vie depuis moins de 2 minutes (> intervalle des messages status)
const ONLINE_WINDOW_MS = 2 * 60 * 1000;

// POST /api/pointeuses : génère une pointeuse et son code BIOS
router.post(
  "/pointeuses",
  requirePermission("generer_bios", 2),
  async (req, res) => {
    try {
      const departement_id = oid(req.body.departement_id);
      const nom = text(req.body.nom, 80) || "Pointeuse";

      if (!departement_id)
        return res.status(400).json({ error: "departement_id invalide" });

      // 1. Le département doit exister et être actif (entreprise et site en sont déduits)
      const checkDept = await getDB().execute({
        sql: "SELECT entreprise_id, site_id, statut FROM departements WHERE id = ?",
        args: [departement_id],
      });
      const dept = checkDept.rows[0];

      if (!dept)
        return res.status(404).json({ error: "Département introuvable" });
      if (dept.statut && dept.statut !== "actif") {
        return res
          .status(409)
          .json({ error: "Département archivé ou inactif" });
      }

      // 2. Le département doit être dans le périmètre de l'utilisateur
      if (!canSite(req.user.scope, dept.entreprise_id, dept.site_id)) {
        return res
          .status(403)
          .json({ error: "Ce département est hors de votre périmètre" });
      }

      // 3. Générer un code BIOS unique
      let insertedDoc = null;
      for (let attempt = 0; attempt < 10; attempt++) {
        const pairing_code = Math.floor(
          100000 + Math.random() * 900000,
        ).toString();
        const serial = `BIOS-${pairing_code}`;
        const id = generateId();
        const creeLe = new Date().toISOString();

        try {
          await getDB().execute({
            sql: `INSERT INTO pointeuses (
            id, serial, nom, departement_id, entreprise_id, site_id, 
            bios_pairing_code, bios_statut, bios_date_generation, cree_le
          ) VALUES (?, ?, ?, ?, ?, ?, ?, 'Inactif', ?, ?)`,
            args: [
              id,
              serial,
              nom,
              departement_id,
              dept.entreprise_id,
              dept.site_id,
              pairing_code,
              creeLe,
              creeLe,
            ],
          });
          insertedDoc = { id, serial, nom, pairing_code };
          break;
        } catch (err) {
          if (
            err.message &&
            err.message.includes("UNIQUE constraint failed")
          ) {
            continue;
          }
          throw err;
        }
      }

      if (!insertedDoc) {
        return res.status(503).json({
          error: "Impossible de générer un code BIOS unique, réessayez",
        });
      }

      // 4. Traçabilité : qui a généré quel code
      await logAction({
        utilisateurId: req.user.id,
        entrepriseId: dept.entreprise_id,
        action: "generate_bios",
        details: {
          serial: insertedDoc.serial,
          departement_id,
          site_id: dept.site_id,
        },
        ip: req.ip,
      });

      res.status(201).json({
        success: true,
        message: "Pointeuse et code BIOS générés",
        id: insertedDoc.id,
        serial: insertedDoc.serial,
        pairing_code: insertedDoc.pairing_code,
        departement_id,
        entreprise_id: dept.entreprise_id,
        site_id: dept.site_id,
      });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: "Erreur lors de la génération" });
    }
  },
);

// GET /api/pointeuses : liste, limitée au périmètre de l'utilisateur
router.get(
  "/pointeuses",
  requirePermission("voir_pointeuses", 1),
  async (req, res) => {
    try {
      let sql = `SELECT p.id, p.serial, p.nom, p.entreprise_id, p.site_id, p.departement_id,
                        p.bios_statut, p.statut, p.mode, p.last_seen, p.online_since, p.version,
                        p.templates, p.rssi, p.offline_pending,
                        e.nom AS entreprise_nom
                 FROM pointeuses p
                 LEFT JOIN entreprises e ON p.entreprise_id = e.id`;
      const args = [];
      const conditions = [];

      const sc = scopeWhere(req.user.scope, {
        ent: "p.entreprise_id",
        site: "p.site_id",
      });
      if (sc.clause) {
        conditions.push(sc.clause);
        args.push(...sc.args);
      }

      if (req.query.entreprise_id) {
        const id = oid(req.query.entreprise_id);
        if (!id)
          return res.status(400).json({ error: "entreprise_id invalide" });
        conditions.push("p.entreprise_id = ?");
        args.push(id);
      }

      if (!req.query.tous) {
        conditions.push("p.statut = 'actif'");
      }

      if (conditions.length) sql += " WHERE " + conditions.join(" AND ");
      sql += " ORDER BY p.serial ASC";

      const result = await getDB().execute({ sql, args });

      const now = Date.now();
      res.json(
        result.rows.map((r) => ({
          ...r,
          en_ligne:
            !!r.last_seen &&
            now - new Date(r.last_seen).getTime() < ONLINE_WINDOW_MS,
        })),
      );
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: "Erreur de lecture" });
    }
  },
);

// GET /api/pointeuses/:id (accepte UUID ou serial BIOS-XXXXXX)
router.get(
  "/pointeuses/:id",
  requirePermission("voir_pointeuses", 1),
  async (req, res) => {
    try {
      const idOrSerial = req.params.id;
      const isUuid = !!oid(idOrSerial);
      const resTerm = await getDB().execute({
        sql: isUuid
          ? "SELECT * FROM pointeuses WHERE id = ?"
          : "SELECT * FROM pointeuses WHERE serial = ?",
        args: [idOrSerial],
      });
      const p = resTerm.rows[0];
      if (!p) return res.status(404).json({ error: "Pointeuse introuvable" });

      if (!canSite(req.user.scope, p.entreprise_id, p.site_id)) {
        return res
          .status(403)
          .json({ error: "Cette pointeuse est hors de votre périmètre" });
      }

      const resEmpCount = await getDB().execute({
        sql: "SELECT COUNT(*) as count FROM empreintes WHERE serial = ?",
        args: [p.serial],
      });

      const now = Date.now();
      res.json({
        ...p,
        empreintes_count: resEmpCount.rows[0].count,
        en_ligne:
          !!p.last_seen &&
          now - new Date(p.last_seen).getTime() < ONLINE_WINDOW_MS,
      });
    } catch (error) {
      res.status(500).json({ error: "Erreur de lecture" });
    }
  },
);

// PUT /api/pointeuses/:id (renommer, changer mode, ou déplacer de département dans la même entreprise)
router.put(
  "/pointeuses/:id",
  requirePermission("gerer_pointeuses", 2),
  async (req, res) => {
    try {
      const id = oid(req.params.id);
      if (!id) return res.status(400).json({ error: "identifiant invalide" });

      const check = await getDB().execute({
        sql: "SELECT * FROM pointeuses WHERE id = ?",
        args: [id],
      });
      const p = check.rows[0];
      if (!p) return res.status(404).json({ error: "Pointeuse introuvable" });

      if (!canSite(req.user.scope, p.entreprise_id, p.site_id)) {
        return res
          .status(403)
          .json({ error: "Cette pointeuse est hors de votre périmètre" });
      }

      const setClauses = [];
      const args = [];

      if (req.body.nom !== undefined) {
        const v = text(req.body.nom, 80);
        if (!v) return res.status(400).json({ error: "nom invalide" });
        setClauses.push("nom = ?");
        args.push(v);
      }

      if (req.body.mode !== undefined) {
        if (!["normal", "enrolement", "maintenance"].includes(req.body.mode)) {
          return res.status(400).json({
            error: "mode invalide ('normal', 'enrolement', 'maintenance')",
          });
        }
        setClauses.push("mode = ?");
        args.push(req.body.mode);
      }

      if (req.body.statut !== undefined) {
        if (!["actif", "archive"].includes(req.body.statut)) {
          return res.status(400).json({ error: "statut : 'actif' ou 'archive'" });
        }
        setClauses.push("statut = ?");
        args.push(req.body.statut);
      }

      if (req.body.departement_id !== undefined) {
        const deptId = oid(req.body.departement_id);
        if (!deptId)
          return res.status(400).json({ error: "departement_id invalide" });

        const checkDept = await getDB().execute({
          sql: "SELECT entreprise_id, site_id, statut FROM departements WHERE id = ?",
          args: [deptId],
        });
        const dept = checkDept.rows[0];
        if (!dept || dept.statut !== "actif") {
          return res
            .status(404)
            .json({ error: "Département introuvable ou archivé" });
        }
        if (String(dept.entreprise_id) !== String(p.entreprise_id)) {
          // Interdit si la pointeuse a déjà des empreintes
          const resCount = await getDB().execute({
            sql: "SELECT COUNT(*) as count FROM empreintes WHERE serial = ?",
            args: [p.serial],
          });
          if (resCount.rows[0].count > 0) {
            return res.status(409).json({
              error:
                "Impossible de changer l'entreprise d'une pointeuse contenant déjà des empreintes",
            });
          }
        }
        if (!canSite(req.user.scope, dept.entreprise_id, dept.site_id)) {
          return res
            .status(403)
            .json({ error: "Département cible hors de votre périmètre" });
        }
        setClauses.push("departement_id = ?", "site_id = ?", "entreprise_id = ?");
        args.push(deptId, dept.site_id, dept.entreprise_id);
      }

      if (!setClauses.length)
        return res.status(400).json({ error: "rien à modifier" });

      args.push(id);
      await getDB().execute({
        sql: `UPDATE pointeuses SET ${setClauses.join(", ")} WHERE id = ?`,
        args,
      });

      await logAction({
        utilisateurId: req.user.id,
        entrepriseId: p.entreprise_id,
        action: "update_pointeuse",
        details: { id, serial: p.serial, champs: Object.keys(req.body) },
        ip: req.ip,
      });

      const updated = await getDB().execute({
        sql: "SELECT * FROM pointeuses WHERE id = ?",
        args: [id],
      });
      res.json(updated.rows[0]);
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: "Erreur d'écriture" });
    }
  },
);

// DELETE /api/pointeuses/:id (archivage)
router.delete(
  "/pointeuses/:id",
  requirePermission("gerer_pointeuses", 2),
  async (req, res) => {
    try {
      const id = oid(req.params.id);
      if (!id) return res.status(400).json({ error: "identifiant invalide" });

      const check = await getDB().execute({
        sql: "SELECT entreprise_id, site_id, serial FROM pointeuses WHERE id = ?",
        args: [id],
      });
      const p = check.rows[0];
      if (!p) return res.status(404).json({ error: "Pointeuse introuvable" });

      if (!canSite(req.user.scope, p.entreprise_id, p.site_id)) {
        return res
          .status(403)
          .json({ error: "Cette pointeuse est hors de votre périmètre" });
      }

      await getDB().execute({
        sql: "UPDATE pointeuses SET statut = 'archive' WHERE id = ?",
        args: [id],
      });

      await logAction({
        utilisateurId: req.user.id,
        entrepriseId: p.entreprise_id,
        action: "archive_pointeuse",
        details: { id, serial: p.serial },
        ip: req.ip,
      });

      res.json({ success: true, statut: "archive" });
    } catch (error) {
      res.status(500).json({ error: "Erreur d'écriture" });
    }
  },
);

module.exports = router;
