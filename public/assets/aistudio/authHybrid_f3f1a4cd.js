// middleware/authHybrid.js
const jwt = require("jsonwebtoken");
const config = require("../config");
const { loadCurrentUser } = require("../services/currentUser");

module.exports = async function authHybrid(req, res, next) {
  // 1. Clé API (Postman / tests) : accès superadmin
  if (req.headers["x-api-key"]) {
    if (req.headers["x-api-key"] === config.API_KEY) {
      req.user = {
        id: null,
        role: "superadmin",
        email: "postman-test",
        entreprise_id: null,
        portee: "entreprise",
        scope: { all: true, entrepriseIds: null, siteIds: null },
      };
      return next();
    }
    return res.status(401).json({ error: "Clé API invalide" });
  }

  // 2. Token JWT (application mobile)
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res
      .status(401)
      .json({ error: "Authentification requise (Token ou Clé API)" });
  }

  let decoded;
  try {
    decoded = jwt.verify(authHeader.split(" ")[1], config.JWT_SECRET);
  } catch (error) {
    return res.status(401).json({ error: "Token invalide ou expiré" });
  }

  try {
    // Rôle, entreprise, statut et portée relus en base à chaque requête
    const user = await loadCurrentUser(decoded.id);
    if (!user) {
      return res
        .status(401)
        .json({ error: "Compte introuvable ou désactivé" });
    }
    req.user = user;
    next();
  } catch (error) {
    console.error("Erreur authHybrid :", error);
    res.status(500).json({ error: "Erreur d'authentification" });
  }
};
