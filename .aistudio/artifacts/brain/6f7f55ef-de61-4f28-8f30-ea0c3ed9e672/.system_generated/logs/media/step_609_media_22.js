// middleware/authHybrid.js
const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const config = require("../config");
const { getDB } = require("../db");
const { loadCurrentUser } = require("../services/currentUser");

module.exports = async function authHybrid(req, res, next) {
  // 1. Clé API (Postman / tests) : accès superadmin
  if (req.headers["x-api-key"]) {
    if (config.API_KEY && req.headers["x-api-key"] === config.API_KEY) {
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

  // 2. Token JWT (application mobile / web)
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res
      .status(401)
      .json({ error: "Authentification requise (Token ou Clé API)" });
  }

  const token = authHeader.split(" ")[1];
  let decoded;
  try {
    decoded = jwt.verify(token, config.JWT_SECRET);
  } catch (error) {
    return res.status(401).json({ error: "Token invalide ou expiré" });
  }

  try {
    const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
    const resSession = await getDB().execute({
      sql: "SELECT id, expire_le FROM sessions WHERE token_hash = ?",
      args: [tokenHash],
    });
    const session = resSession.rows[0];
    if (!session || session.expire_le <= new Date().toISOString()) {
      return res.status(401).json({ error: "Session expirée ou révoquée" });
    }

    // Rôle, entreprise, statut et portée relus en base à chaque requête
    const user = await loadCurrentUser(decoded.id);
    if (!user) {
      return res
        .status(401)
        .json({ error: "Compte introuvable ou désactivé" });
    }
    req.user = user;
    req.tokenHash = tokenHash;
    next();
  } catch (error) {
    console.error("Erreur authHybrid :", error);
    res.status(500).json({ error: "Erreur d'authentification" });
  }
};
