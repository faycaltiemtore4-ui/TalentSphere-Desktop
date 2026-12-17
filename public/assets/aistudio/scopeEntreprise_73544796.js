// middleware/scopeEntreprise.js
// Isolation des données : un admin / rh / employé ne travaille QUE sur son entreprise.
// Le superadmin et le technicien (rôles globaux) ne sont pas restreints.
//
// Après ce middleware, les routes lisent :
//   req.scopeEntrepriseId  -> l'entreprise imposée (ou null si accès global)
// et doivent l'utiliser À LA PLACE de ce que le client envoie dans l'URL ou le corps.

const GLOBAL_ROLES = ["superadmin", "technicien"];

module.exports = function scopeEntreprise(req, res, next) {
  const u = req.user;
  req.scopeEntrepriseId = null;

  if (!u || GLOBAL_ROLES.includes(u.role)) return next();

  if (!u.entreprise_id) {
    return res
      .status(403)
      .json({ error: "Aucune entreprise associée à ce compte" });
  }

  req.scopeEntrepriseId = u.entreprise_id;
  next();
};
