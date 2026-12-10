// middleware/permissions.js
const { getDB } = require("../db");

module.exports = function requirePermission(permission, niveauRequis = 1) {
  return async (req, res, next) => {
    if (!req.user || !req.user.role) {
      return res
        .status(403)
        .json({ error: "Accès refusé. Utilisateur non authentifié." });
    }

    // Le superadmin a TOUS les droits
    if (req.user.role === "superadmin") {
      return next();
    }

    try {
      // 1. Vérifier d'abord les surcharges individuelles (priorité absolue)
      const resUserPerm = await getDB().execute({
        sql: "SELECT actif FROM utilisateur_permissions WHERE utilisateur_id = ? AND permission = ?",
        args: [req.user.id, permission],
      });

      let niveauActuel = 0;
      if (resUserPerm.rows[0]) {
        // Une surcharge individuelle existe : elle prime sur le rôle
        niveauActuel = resUserPerm.rows[0].actif;
      } else {
        // Sinon, on lit les permissions du rôle
        const resRolePerm = await getDB().execute({
          sql: "SELECT actif FROM role_permissions WHERE role = ? AND permission = ?",
          args: [req.user.role, permission],
        });
        niveauActuel = resRolePerm.rows[0] ? resRolePerm.rows[0].actif : 0;
      }

      // 2. Vérifier que le niveau est suffisant
      if (niveauActuel < niveauRequis) {
        return res.status(403).json({
          error: `Permission refusée. Niveau requis : ${niveauRequis}, niveau actuel : ${niveauActuel}.`,
        });
      }

      next();
    } catch (error) {
      console.error("Erreur vérification permission:", error);
      res
        .status(500)
        .json({ error: "Erreur interne de vérification des permissions" });
    }
  };
};
