// middleware/authJWT.js
const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const config = require("../config");
const { getDB } = require("../db");
const { loadCurrentUser } = require("../services/currentUser");

module.exports = async function authJWT(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res
      .status(401)
      .json({ error: "Authentification requise (Token JWT)" });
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
    console.error("Erreur authJWT :", error);
    res.status(500).json({ error: "Erreur d'authentification" });
  }
};
