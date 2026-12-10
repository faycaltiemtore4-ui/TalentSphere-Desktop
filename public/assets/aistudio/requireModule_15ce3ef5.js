// middleware/requireModule.js
const { getDB } = require("../db");

// Rôles globaux : pas liés à une entreprise, donc pas de vérification de module
// (le technicien installe les pointeuses chez n'importe quelle entreprise)
const GLOBAL_ROLES = ["superadmin", "technicien"];

module.exports = function requireModule(moduleCode) {
  return async (req, res, next) => {
    if (!req.user || !req.user.role) {
      return res.status(403).json({ error: "Accès refusé." });
    }
    if (GLOBAL_ROLES.includes(req.user.role)) return next();

    const entrepriseId = req.user.entreprise_id;
    if (!entrepriseId) {
      return res
        .status(403)
        .json({ error: "Aucune entreprise associée à cet utilisateur." });
    }

    try {
      const result = await getDB().execute({
        sql: `SELECT 1 FROM entreprise_modules 
              WHERE entreprise_id = ? AND module_code = ? AND date_desactivation IS NULL`,
        args: [entrepriseId, moduleCode],
      });

      if (!result.rows[0]) {
        return res.status(403).json({
          error: `Le module '${moduleCode}' n'est pas activé pour votre entreprise.`,
        });
      }

      next();
    } catch (error) {
      console.error("Erreur vérification module:", error);
      res
        .status(500)
        .json({ error: "Erreur interne de vérification du module." });
    }
  };
};
