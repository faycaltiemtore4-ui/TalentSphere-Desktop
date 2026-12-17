// middleware/requireScope.js
const { getDB } = require("../db");

module.exports = function requireScope() {
  return async (req, res, next) => {
    try {
      const { role, entreprise_id: userEntrepriseId, id: userId } = req.user;

      // 1. Superadmin : passe toujours
      if (role === "superadmin") return next();

      // 2. Récupérer l'entreprise ciblée par la requête
      // (on la cherche dans le body, les params ou la query)
      const cibleEntrepriseId =
        req.body?.entreprise_id ||
        req.params?.entreprise_id ||
        req.query?.entreprise_id;

      // Si l'utilisateur n'a pas d'entreprise (technicien), on vérifie ses entreprises confiées
      if (role === "technicien") {
        const resEnt = await getDB().execute({
          sql: "SELECT entreprise_id FROM utilisateur_entreprises WHERE utilisateur_id = ? AND entreprise_id = ?",
          args: [userId, cibleEntrepriseId],
        });
        if (!resEnt.rows[0]) {
          return res.status(403).json({
            error: "Accès refusé. Cette entreprise ne vous est pas confiée.",
          });
        }
        return next();
      }

      // Pour les autres rôles, on vérifie que l'entreprise ciblée est la leur
      if (cibleEntrepriseId && cibleEntrepriseId !== userEntrepriseId) {
        return res.status(403).json({
          error:
            "Accès refusé. Vous ne pouvez pas agir sur une autre entreprise.",
        });
      }

      // 3. Vérifier la portée des sites (si portée = 'sites')
      const resUser = await getDB().execute({
        sql: "SELECT portee FROM utilisateurs WHERE id = ?",
        args: [userId],
      });
      if (resUser.rows[0]?.portee === "sites") {
        const cibleSiteId =
          req.body?.site_id || req.params?.site_id || req.query?.site_id;
        if (cibleSiteId) {
          const resSite = await getDB().execute({
            sql: "SELECT site_id FROM utilisateur_sites WHERE utilisateur_id = ? AND site_id = ?",
            args: [userId, cibleSiteId],
          });
          if (!resSite.rows[0]) {
            return res.status(403).json({
              error:
                "Accès refusé. Ce site ne fait pas partie de votre portée.",
            });
          }
        }
      }

      next();
    } catch (error) {
      console.error("Erreur requireScope :", error);
      res.status(500).json({ error: "Erreur de vérification de la portée" });
    }
  };
};
