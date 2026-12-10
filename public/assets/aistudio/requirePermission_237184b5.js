// middleware/requirePermission.js
const { getDB } = require("../db");

module.exports = function requirePermission(permission, niveauRequis) {
  return async (req, res, next) => {
    try {
      const { role, id: userId } = req.user;

      // 1. Superadmin : passe toujours
      if (role === "superadmin") return next();

      // 2. Récupérer les permissions du rôle
      const resRolePerms = await getDB().execute({
        sql: "SELECT actif FROM role_permissions WHERE role = ? AND permission = ?",
        args: [role, permission],
      });
      let niveau = resRolePerms.rows[0]?.actif || 0;

      // 3. Vérifier les surcharges individuelles
      const resOverrides = await getDB().execute({
        sql: "SELECT actif FROM utilisateur_permissions WHERE utilisateur_id = ? AND permission = ?",
        args: [userId, permission],
      });
      if (resOverrides.rows[0]) {
        niveau = resOverrides.rows[0].actif;
      }

      // 4. Vérifier le niveau
      if (niveau < niveauRequis) {
        return res.status(403).json({
          error: `Accès refusé. Droit '${permission}' niveau ${niveauRequis} requis (vous avez ${niveau}).`,
        });
      }

      next();
    } catch (error) {
      console.error("Erreur requirePermission :", error);
      res.status(500).json({ error: "Erreur de vérification des droits" });
    }
  };
};
