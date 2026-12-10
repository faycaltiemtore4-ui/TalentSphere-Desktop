// routes/admin.js
const express = require("express");
const { getDB } = require("../db");
const requirePermission = require("../middleware/permissions");
const { logAction } = require("../services/logger");

const router = express.Router();

// ==========================================================
// GESTION DES UTILISATEURS ET PERMISSIONS
// ==========================================================

// GET /api/admin/utilisateurs
router.get(
  "/admin/utilisateurs",
  requirePermission("gerer_utilisateurs", 2),
  async (req, res) => {
    try {
      const result = await getDB().execute({
        sql: `SELECT u.id, u.email, u.role, u.entreprise_id, u.cree_le, e.nom as entreprise_nom 
            FROM utilisateurs u 
            LEFT JOIN entreprises e ON u.entreprise_id = e.id 
            ORDER BY u.email ASC`,
      });
      res.json(result.rows);
    } catch (error) {
      res.status(500).json({ error: "Erreur de lecture" });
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
// Voir les modules actifs + le catalogue complet
router.get(
  "/admin/entreprises/:id/modules",
  requirePermission("gerer_entreprises", 2),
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
// Activer un module pour une entreprise
router.put(
  "/admin/entreprises/:id/modules/:moduleCode",
  requirePermission("gerer_entreprises", 2),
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
// Désactiver un module
router.delete(
  "/admin/entreprises/:id/modules/:moduleCode",
  requirePermission("gerer_entreprises", 2),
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

module.exports = router;
