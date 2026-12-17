// services/currentUser.js
// Charge l'utilisateur FRAIS depuis la base (rôle, entreprise, statut) + sa portée.
// Évite de faire confiance à un token vieux de plusieurs jours.
const { getDB } = require("../db");

async function loadCurrentUser(userId) {
  if (!userId) return null;
  const db = getDB();

  const r = await db.execute({
    sql: "SELECT id, email, role, entreprise_id, portee, statut FROM utilisateurs WHERE id = ?",
    args: [userId],
  });
  const u = r.rows[0];
  if (!u || u.statut === "desactive") return null;

  let scope;
  if (u.role === "superadmin") {
    scope = { all: true, entrepriseIds: null, siteIds: null };
  } else if (u.role === "technicien") {
    // Technicien : les entreprises entières qui lui sont confiées
    const e = await db.execute({
      sql: "SELECT entreprise_id FROM utilisateur_entreprises WHERE utilisateur_id = ?",
      args: [u.id],
    });
    scope = {
      all: false,
      entrepriseIds: e.rows.map((x) => x.entreprise_id),
      siteIds: null,
    };
  } else {
    // Admin, RH, employé : leur entreprise, éventuellement limitée à certains sites
    let siteIds = null;
    if (u.portee === "sites") {
      const s = await db.execute({
        sql: "SELECT site_id FROM utilisateur_sites WHERE utilisateur_id = ?",
        args: [u.id],
      });
      siteIds = s.rows.map((x) => x.site_id);
    }
    scope = {
      all: false,
      entrepriseIds: u.entreprise_id ? [u.entreprise_id] : [],
      siteIds,
    };
  }

  return {
    id: u.id,
    email: u.email,
    role: u.role,
    entreprise_id: u.entreprise_id,
    portee: u.portee || "entreprise",
    scope,
  };
}

module.exports = { loadCurrentUser };
