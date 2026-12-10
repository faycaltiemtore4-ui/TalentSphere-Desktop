// middleware/scope.js : outils de PORTÉE (remplace scopeEntreprise.js, à supprimer)
// req.user.scope = { all, entrepriseIds, siteIds }
//   all           : true pour le superadmin
//   entrepriseIds : entreprises accessibles
//   siteIds       : null = tous les sites de ces entreprises ; sinon liste limitée

const marks = (n) => Array(n).fill("?").join(",");

// Condition SQL qui limite une requête au périmètre de l'utilisateur.
// Colonnes configurables : scopeWhere(scope, { ent: "p.entreprise_id", site: "p.site_id" })
// site: null = ne pas filtrer par site (ex. table des entreprises).
function scopeWhere(scope, { ent = "entreprise_id", site = "site_id" } = {}) {
  if (!scope || scope.all) return { clause: "", args: [] };
  if (!scope.entrepriseIds || !scope.entrepriseIds.length)
    return { clause: "1 = 0", args: [] };

  let clause = `${ent} IN (${marks(scope.entrepriseIds.length)})`;
  const args = [...scope.entrepriseIds];

  if (site && scope.siteIds) {
    if (!scope.siteIds.length) return { clause: "1 = 0", args: [] };
    clause += ` AND ${site} IN (${marks(scope.siteIds.length)})`;
    args.push(...scope.siteIds);
  }
  return { clause: `(${clause})`, args };
}

// L'entreprise est dans le périmètre (lecture)
function canEntreprise(scope, entrepriseId) {
  return !!scope && (scope.all || scope.entrepriseIds.includes(entrepriseId));
}

// Gérer l'entreprise entière (créer un site, archiver...) : exclut les comptes limités à des sites
function canManageEntreprise(scope, entrepriseId) {
  return (
    !!scope &&
    (scope.all || (scope.entrepriseIds.includes(entrepriseId) && !scope.siteIds))
  );
}

// Le site est dans le périmètre
function canSite(scope, entrepriseId, siteId) {
  if (!scope) return false;
  if (scope.all) return true;
  if (!scope.entrepriseIds.includes(entrepriseId)) return false;
  if (scope.siteIds) return siteId != null && scope.siteIds.includes(siteId);
  return true;
}

module.exports = { scopeWhere, canEntreprise, canManageEntreprise, canSite };
