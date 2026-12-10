// services/joursFeries.js
const Holidays = require("date-holidays");

/**
 * Récupère les jours fériés du Burkina Faso pour une année donnée.
 * @param {number} annee - L'année souhaitée (ex: 2026)
 * @returns {Array} - Tableau d'objets { date: 'YYYY-MM-DD', nom: '...' }
 */
function getJoursFeriesBurkina(annee) {
  // Initialisation pour le Burkina Faso (code ISO: BF)
  const hd = new Holidays("BF");

  // Récupère tous les jours fériés de l'année
  const fetes = hd.getHolidays(annee);

  // On ne garde que les jours fériés "public" (fériés légaux)
  return fetes
    .filter((fete) => fete.type === "public")
    .map((fete) => {
      // fete.date est au format "YYYY-MM-DD HH:mm:ss"
      // On ne garde que la partie date "YYYY-MM-DD"
      const dateStr = fete.date.split(" ")[0];
      return {
        date: dateStr,
        nom: fete.name,
      };
    });
}

module.exports = { getJoursFeriesBurkina };
