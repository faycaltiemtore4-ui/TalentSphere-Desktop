// routes/admin.js
const express = require("express");
const { getDB } = require("../db");
const { oid, paging } = require("../utils");
const requirePermission = require("../middleware/permissions");
const { scopeWhere, canManageEntreprise } = require("../middleware/scope");
const { logAction } = require("../services/logger");

const router = express.Router();

// ==========================================================
// GESTION DES UTILISATEURS ET PERMISSIONS
// ==========================================================

// GET /api/admin/utilisateurs
router.get(
  "/admin/utilisateurs",
  requirePermission("gerer_utilisateurs", 1),
  async (req, res) => {
    try {
      let sql = `SELECT u.id, u.email, u.role, u.entreprise_id, u.portee, u.statut, u.cree_le, e.nom as entreprise_nom 
                 FROM utilisateurs u 
                 LEFT JOIN entreprises e ON u.entreprise_id = e.id`;
      const args = [];
      const conditions = [];

      const sc = scopeWhere(req.user.scope, { ent: "u.entreprise_id", site: null });
      if (sc.clause) {
        conditions.push(sc.clause);
        args.push(...sc.args);
      }

      if (conditions.length) sql += " WHERE " + conditions.join(" AND ");
      sql += " ORDER BY u.email ASC";

      const result = await getDB().execute({ sql, args });
      res.json(result.rows);
    } catch (error) {
      res.status(500).json({ error: "Erreur de lecture" });
    }
  },
);

// PUT /api/admin/utilisateurs/:id : modifier statut, rôle, portée ou entreprise d'un utilisateur
router.put(
  "/admin/utilisateurs/:id",
  requirePermission("gerer_utilisateurs", 2),
  async (req, res) => {
    try {
      const userId = oid(req.params.id);
      if (!userId) return res.status(400).json({ error: "identifiant invalide" });

      const resUser = await getDB().execute({
        sql: "SELECT id, email, role, entreprise_id, portee, statut FROM utilisateurs WHERE id = ?",
        args: [userId],
      });
      const target = resUser.rows[0];
      if (!target)
        return res.status(404).json({ error: "Utilisateur introuvable" });

      if (
        !req.user.scope?.all &&
        (!target.entreprise_id ||
          !canManageEntreprise(req.user.scope, target.entreprise_id))
      ) {
        return res
          .status(403)
          .json({ error: "Cet utilisateur est hors de votre périmètre" });
      }

      const setClauses = [];
      const args = [];

      if (req.body.statut !== undefined) {
        if (!["actif", "desactive"].includes(req.body.statut)) {
          return res
            .status(400)
            .json({ error: "statut invalide ('actif' ou 'desactive')" });
        }
        setClauses.push("statut = ?");
        args.push(req.body.statut);
      }

      if (req.body.role !== undefined) {
        if (
          !["superadmin", "admin", "rh", "technicien", "employe"].includes(
            req.body.role,
          )
        ) {
          return res.status(400).json({ error: "rôle invalide" });
        }
        if (
          req.user.role !== "superadmin" &&
          ["superadmin", "technicien"].includes(req.body.role)
        ) {
          return res
            .status(403)
            .json({ error: "Seul un superadmin peut attribuer ce rôle" });
        }
        setClauses.push("role = ?");
        args.push(req.body.role);
      }

      if (req.body.portee !== undefined) {
        if (!["entreprise", "sites"].includes(req.body.portee)) {
          return res
            .status(400)
            .json({ error: "portee invalide ('entreprise' ou 'sites')" });
        }
        setClauses.push("portee = ?");
        args.push(req.body.portee);
      }

      if (req.body.entreprise_id !== undefined) {
        if (req.body.entreprise_id === null || req.body.entreprise_id === "") {
          if (req.user.role !== "superadmin") {
            return res.status(403).json({
              error: "Seul un superadmin peut détacher un utilisateur d'une entreprise",
            });
          }
          setClauses.push("entreprise_id = ?");
          args.push(null);
        } else {
          const entId = oid(req.body.entreprise_id);
          if (!entId)
            return res.status(400).json({ error: "entreprise_id invalide" });
          if (!canManageEntreprise(req.user.scope, entId)) {
            return res
              .status(403)
              .json({ error: "Entreprise cible hors de votre périmètre" });
          }
          setClauses.push("entreprise_id = ?");
          args.push(entId);
        }
      }

      if (!setClauses.length)
        return res.status(400).json({ error: "rien à modifier" });

      args.push(userId);
      await getDB().execute({
        sql: `UPDATE utilisateurs SET ${setClauses.join(", ")} WHERE id = ?`,
        args,
      });

      // Si le compte est désactivé, révoquer ses sessions immédiatement
      if (req.body.statut === "desactive") {
        await getDB().execute({
          sql: "DELETE FROM sessions WHERE utilisateur_id = ?",
          args: [userId],
        });
      }

      await logAction({
        utilisateurId: req.user.id,
        entrepriseId: target.entreprise_id,
        action: "update_utilisateur",
        details: { targetUserId: userId, champs: Object.keys(req.body) },
        ip: req.ip,
      });

      const updated = await getDB().execute({
        sql: "SELECT id, email, role, entreprise_id, portee, statut, cree_le FROM utilisateurs WHERE id = ?",
        args: [userId],
      });
      res.json(updated.rows[0]);
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: "Erreur d'écriture" });
    }
  },
);

// PUT /api/admin/utilisateurs/:id/sites : définir les sites autorisés (portee = 'sites')
router.put(
  "/admin/utilisateurs/:id/sites",
  requirePermission("gerer_utilisateurs", 2),
  async (req, res) => {
    try {
      const userId = oid(req.params.id);
      if (!userId) return res.status(400).json({ error: "identifiant invalide" });
      if (!Array.isArray(req.body.site_ids)) {
        return res.status(400).json({ error: "site_ids (tableau) requis" });
      }

      const resUser = await getDB().execute({
        sql: "SELECT id, entreprise_id FROM utilisateurs WHERE id = ?",
        args: [userId],
      });
      const target = resUser.rows[0];
      if (!target)
        return res.status(404).json({ error: "Utilisateur introuvable" });

      if (
        !req.user.scope?.all &&
        (!target.entreprise_id ||
          !canManageEntreprise(req.user.scope, target.entreprise_id))
      ) {
        return res
          .status(403)
          .json({ error: "Cet utilisateur est hors de votre périmètre" });
      }

      const siteIds = [];
      for (const rawId of req.body.site_ids) {
        const sid = oid(rawId);
        if (!sid)
          return res.status(400).json({ error: `site_id invalide : ${rawId}` });
        const resSite = await getDB().execute({
          sql: "SELECT id, entreprise_id FROM sites WHERE id = ? AND statut = 'actif'",
          args: [sid],
        });
        const site = resSite.rows[0];
        if (!site)
          return res.status(404).json({ error: `Site introuvable : ${sid}` });
        if (
          target.entreprise_id &&
          String(site.entreprise_id) !== String(target.entreprise_id)
        ) {
          return res.status(409).json({
            error: `Le site ${sid} n'appartient pas à l'entreprise de l'utilisateur`,
          });
        }
        siteIds.push(sid);
      }

      await getDB().execute({
        sql: "DELETE FROM utilisateur_sites WHERE utilisateur_id = ?",
        args: [userId],
      });
      for (const sid of siteIds) {
        await getDB().execute({
          sql: "INSERT OR IGNORE INTO utilisateur_sites (utilisateur_id, site_id) VALUES (?, ?)",
          args: [userId, sid],
        });
      }

      const nouvellePortee = siteIds.length > 0 ? "sites" : "entreprise";
      await getDB().execute({
        sql: "UPDATE utilisateurs SET portee = ? WHERE id = ?",
        args: [nouvellePortee, userId],
      });

      await logAction({
        utilisateurId: req.user.id,
        entrepriseId: target.entreprise_id,
        action: "update_user_sites",
        details: { targetUserId: userId, site_ids: siteIds },
        ip: req.ip,
      });

      res.json({ success: true, portee: nouvellePortee, site_ids: siteIds });
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: "Erreur d'écriture" });
    }
  },
);

// PUT /api/admin/utilisateurs/:id/entreprises : entreprises confiées à un technicien
router.put(
  "/admin/utilisateurs/:id/entreprises",
  requirePermission("gerer_utilisateurs", 2),
  async (req, res) => {
    try {
      if (req.user.role !== "superadmin") {
        return res
          .status(403)
          .json({ error: "Réservé au superadmin" });
      }

      const userId = oid(req.params.id);
      if (!userId) return res.status(400).json({ error: "identifiant invalide" });
      if (!Array.isArray(req.body.entreprise_ids)) {
        return res
          .status(400)
          .json({ error: "entreprise_ids (tableau) requis" });
      }

      const resUser = await getDB().execute({
        sql: "SELECT id, role FROM utilisateurs WHERE id = ?",
        args: [userId],
      });
      const target = resUser.rows[0];
      if (!target)
        return res.status(404).json({ error: "Utilisateur introuvable" });
      if (target.role !== "technicien") {
        return res.status(400).json({
          error: "Les entreprises confiées s'appliquent uniquement au rôle technicien",
        });
      }

      const entIds = [];
      for (const rawId of req.body.entreprise_ids) {
        const eid = oid(rawId);
        if (!eid)
          return res
            .status(400)
            .json({ error: `entreprise_id invalide : ${rawId}` });
        const resEnt = await getDB().execute({
          sql: "SELECT id FROM entreprises WHERE id = ? AND statut = 'actif'",
          args: [eid],
        });
        if (!resEnt.rows[0])
          return res
            .status(404)
            .json({ error: `Entreprise introuvable : ${eid}` });
        entIds.push(eid);
      }

      await getDB().execute({
        sql: "DELETE FROM utilisateur_entreprises WHERE utilisateur_id = ?",
        args: [userId],
      });
      for (const eid of entIds) {
        await getDB().execute({
          sql: "INSERT OR IGNORE INTO utilisateur_entreprises (utilisateur_id, entreprise_id) VALUES (?, ?)",
          args: [userId, eid],
        });
      }

      await logAction({
        utilisateurId: req.user.id,
        action: "update_user_entreprises",
        details: { targetUserId: userId, entreprise_ids: entIds },
        ip: req.ip,
      });

      res.json({ success: true, entreprise_ids: entIds });
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: "Erreur d'écriture" });
    }
  },
);

// GET /api/admin/utilisateurs/:id/permissions
router.get(
  "/admin/utilisateurs/:id/permissions",
  requirePermission("gerer_utilisateurs", 2),
  async (req, res) => {
    try {
      const userId = req.params.id;

      const resUser = await getDB().execute({
        sql: "SELECT role, entreprise_id, email FROM utilisateurs WHERE id = ?",
        args: [userId],
      });
      const user = resUser.rows[0];
      if (!user)
        return res.status(404).json({ error: "Utilisateur introuvable" });

      const resRolePerms = await getDB().execute({
        sql: "SELECT permission, actif FROM role_permissions WHERE role = ?",
        args: [user.role],
      });

      const resOverrides = await getDB().execute({
        sql: "SELECT permission, actif FROM utilisateur_permissions WHERE utilisateur_id = ?",
        args: [userId],
      });

      const permissions = {};
      for (const rp of resRolePerms.rows) {
        permissions[rp.permission] = { niveau: rp.actif, source: "role" };
      }
      for (const ov of resOverrides.rows) {
        permissions[ov.permission] = { niveau: ov.actif, source: "override" };
      }

      res.json({
        utilisateur: {
          id: userId,
          email: user.email,
          role: user.role,
          entreprise_id: user.entreprise_id,
        },
        permissions,
      });
    } catch (error) {
      res.status(500).json({ error: "Erreur de lecture" });
    }
  },
);

// PUT /api/admin/utilisateurs/:id/permissions
router.put(
  "/admin/utilisateurs/:id/permissions",
  requirePermission("gerer_utilisateurs", 2),
  async (req, res) => {
    try {
      const userId = req.params.id;
      const { permission, actif } = req.body;

      if (!permission || ![0, 1, 2].includes(actif)) {
        return res
          .status(400)
          .json({ error: "permission et actif (0, 1 ou 2) requis" });
      }

      const resUser = await getDB().execute({
        sql: "SELECT id FROM utilisateurs WHERE id = ?",
        args: [userId],
      });
      if (!resUser.rows[0])
        return res.status(404).json({ error: "Utilisateur introuvable" });

      await getDB().execute({
        sql: `INSERT INTO utilisateur_permissions (utilisateur_id, permission, actif, modifie_par, modifie_le) 
            VALUES (?, ?, ?, ?, ?) 
            ON CONFLICT(utilisateur_id, permission) DO UPDATE SET actif = ?, modifie_par = ?, modifie_le = ?`,
        args: [
          userId,
          permission,
          actif,
          req.user.id,
          new Date().toISOString(),
          actif,
          req.user.id,
          new Date().toISOString(),
        ],
      });

      await logAction({
        utilisateurId: req.user.id,
        action: "update_user_permission",
        details: { targetUserId: userId, permission, actif },
        ip: req.ip,
      });

      res.json({ success: true, message: "Permission mise à jour" });
    } catch (error) {
      res.status(500).json({ error: "Erreur d'écriture" });
    }
  },
);

// DELETE /api/admin/utilisateurs/:id/permissions/:permission
router.delete(
  "/admin/utilisateurs/:id/permissions/:permission",
  requirePermission("gerer_utilisateurs", 2),
  async (req, res) => {
    try {
      await getDB().execute({
        sql: "DELETE FROM utilisateur_permissions WHERE utilisateur_id = ? AND permission = ?",
        args: [req.params.id, req.params.permission],
      });

      await logAction({
        utilisateurId: req.user.id,
        action: "reset_user_permission",
        details: {
          targetUserId: req.params.id,
          permission: req.params.permission,
        },
        ip: req.ip,
      });

      res.json({ success: true, message: "Surcharge supprimée" });
    } catch (error) {
      res.status(500).json({ error: "Erreur de suppression" });
    }
  },
);

// ==========================================================
// GESTION DES MODULES (LOTS) PAR ENTREPRISE
// ==========================================================

// GET /api/admin/entreprises/:id/modules
router.get(
  "/admin/entreprises/:id/modules",
  requirePermission("gerer_modules", 1),
  async (req, res) => {
    try {
      const entrepriseId = req.params.id;

      const resActifs = await getDB().execute({
        sql: `SELECT module_code FROM entreprise_modules 
            WHERE entreprise_id = ? AND date_desactivation IS NULL`,
        args: [entrepriseId],
      });

      const resCatalogue = await getDB().execute({
        sql: "SELECT code, nom, description FROM modules WHERE actif = 1",
      });

      const actifs = resActifs.rows.map((r) => r.module_code);

      res.json({
        modules_actifs: actifs,
        catalogue: resCatalogue.rows.map((m) => ({
          ...m,
          active: actifs.includes(m.code),
        })),
      });
    } catch (error) {
      res.status(500).json({ error: "Erreur de lecture" });
    }
  },
);

// PUT /api/admin/entreprises/:id/modules/:moduleCode
router.put(
  "/admin/entreprises/:id/modules/:moduleCode",
  requirePermission("gerer_modules", 2),
  async (req, res) => {
    try {
      const { id: entrepriseId, moduleCode } = req.params;

      const resModule = await getDB().execute({
        sql: "SELECT code FROM modules WHERE code = ? AND actif = 1",
        args: [moduleCode],
      });
      if (!resModule.rows[0]) {
        return res
          .status(404)
          .json({ error: `Module '${moduleCode}' introuvable ou inactif.` });
      }

      const resEnt = await getDB().execute({
        sql: "SELECT id FROM entreprises WHERE id = ?",
        args: [entrepriseId],
      });
      if (!resEnt.rows[0])
        return res.status(404).json({ error: "Entreprise introuvable" });

      await getDB().execute({
        sql: `INSERT INTO entreprise_modules (entreprise_id, module_code, date_activation, active_par) 
            VALUES (?, ?, ?, ?) 
            ON CONFLICT(entreprise_id, module_code) DO UPDATE SET date_activation = ?, date_desactivation = NULL, active_par = ?`,
        args: [
          entrepriseId,
          moduleCode,
          new Date().toISOString(),
          req.user.id,
          new Date().toISOString(),
          req.user.id,
        ],
      });

      await logAction({
        utilisateurId: req.user.id,
        entrepriseId,
        action: "activate_module",
        details: { moduleCode },
        ip: req.ip,
      });

      res.json({ success: true, message: `Module '${moduleCode}' activé.` });
    } catch (error) {
      res.status(500).json({ error: "Erreur d'activation" });
    }
  },
);

// DELETE /api/admin/entreprises/:id/modules/:moduleCode
router.delete(
  "/admin/entreprises/:id/modules/:moduleCode",
  requirePermission("gerer_modules", 2),
  async (req, res) => {
    try {
      const { id: entrepriseId, moduleCode } = req.params;

      await getDB().execute({
        sql: `UPDATE entreprise_modules SET date_desactivation = ? 
            WHERE entreprise_id = ? AND module_code = ? AND date_desactivation IS NULL`,
        args: [new Date().toISOString(), entrepriseId, moduleCode],
      });

      await logAction({
        utilisateurId: req.user.id,
        entrepriseId,
        action: "deactivate_module",
        details: { moduleCode },
        ip: req.ip,
      });

      res.json({ success: true, message: `Module '${moduleCode}' désactivé.` });
    } catch (error) {
      res.status(500).json({ error: "Erreur de désactivation" });
    }
  },
);

// ==========================================================
// LOGS D'ACTIVITÉ & STATISTIQUES SUPERADMIN
// ==========================================================

// GET /api/admin/logs
router.get(
  "/admin/logs",
  requirePermission("gerer_utilisateurs", 1),
  async (req, res) => {
    try {
      let sql = `SELECT l.*, u.email as utilisateur_email
                 FROM logs_activite l
                 LEFT JOIN utilisateurs u ON l.utilisateur_id = u.id`;
      const args = [];
      const conditions = [];

      const sc = scopeWhere(req.user.scope, { ent: "l.entreprise_id", site: null });
      if (sc.clause) {
        conditions.push(sc.clause);
        args.push(...sc.args);
      }

      if (req.query.entreprise_id) {
        const id = oid(req.query.entreprise_id);
        if (!id) return res.status(400).json({ error: "entreprise_id invalide" });
        conditions.push("l.entreprise_id = ?");
        args.push(id);
      }
      if (req.query.utilisateur_id) {
        const id = oid(req.query.utilisateur_id);
        if (!id) return res.status(400).json({ error: "utilisateur_id invalide" });
        conditions.push("l.utilisateur_id = ?");
        args.push(id);
      }
      if (req.query.action) {
        conditions.push("l.action = ?");
        args.push(String(req.query.action));
      }

      if (conditions.length) sql += " WHERE " + conditions.join(" AND ");
      sql += " ORDER BY l.cree_le DESC";

      const { limit, skip } = paging(req.query);
      sql += " LIMIT ? OFFSET ?";
      args.push(limit, skip);

      const result = await getDB().execute({ sql, args });
      res.json(result.rows);
    } catch (error) {
      res.status(500).json({ error: "Erreur de lecture des logs" });
    }
  },
);

// GET /api/admin/stats
router.get(
  "/admin/stats",
  requirePermission("gerer_utilisateurs", 1),
  async (req, res) => {
    try {
      const db = getDB();
      const onlineCutoff = new Date(Date.now() - 2 * 60 * 1000).toISOString();
      const todayPrefix = new Date().toISOString().split("T")[0] + "%";

      const [ent, sites, emp, ptsTotal, ptsOnline, users, pointagesJour] =
        await Promise.all([
          db.execute("SELECT COUNT(*) as c FROM entreprises WHERE statut = 'actif'"),
          db.execute("SELECT COUNT(*) as c FROM sites WHERE statut = 'actif'"),
          db.execute("SELECT COUNT(*) as c FROM employes WHERE statut = 'actif'"),
          db.execute("SELECT COUNT(*) as c FROM pointeuses WHERE statut = 'actif'"),
          db.execute({
            sql: "SELECT COUNT(*) as c FROM pointeuses WHERE statut = 'actif' AND last_seen >= ?",
            args: [onlineCutoff],
          }),
          db.execute("SELECT COUNT(*) as c FROM utilisateurs WHERE statut = 'actif'"),
          db.execute({
            sql: "SELECT COUNT(*) as c FROM pointages WHERE date LIKE ?",
            args: [todayPrefix],
          }),
        ]);

      res.json({
        entreprises: ent.rows[0].c,
        sites: sites.rows[0].c,
        employes: emp.rows[0].c,
        pointeuses_total: ptsTotal.rows[0].c,
        pointeuses_en_ligne: ptsOnline.rows[0].c,
        utilisateurs: users.rows[0].c,
        pointages_aujourd_hui: pointagesJour.rows[0].c,
      });
    } catch (error) {
      res.status(500).json({ error: "Erreur de lecture des statistiques" });
    }
  },
);

module.exports = router;
