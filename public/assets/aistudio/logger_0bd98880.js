// services/logger.js
const { getDB, generateId } = require("../db");

/**
 * Enregistre une action dans les logs d'activité
 */
async function logAction({
  utilisateurId,
  entrepriseId,
  action,
  details = {},
  ip = null,
}) {
  try {
    await getDB().execute({
      sql: `INSERT INTO logs_activite (id, utilisateur_id, entreprise_id, action, details, ip, cree_le) 
            VALUES (?, ?, ?, ?, ?, ?, ?)`,
      args: [
        generateId(),
        utilisateurId || null,
        entrepriseId || null,
        action,
        JSON.stringify(details),
        ip,
        new Date().toISOString(),
      ],
    });
  } catch (error) {
    console.error("Erreur lors de l'enregistrement du log:", error.message);
  }
}

module.exports = { logAction };
