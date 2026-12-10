// middleware/authJWT.js
const jwt = require("jsonwebtoken");
const config = require("../config");
const { loadCurrentUser } = require("../services/currentUser");

module.exports = async function authJWT(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res
      .status(401)
      .json({ error: "Authentification requise (Token JWT)" });
  }

  let decoded;
  try {
    decoded = jwt.verify(authHeader.split(" ")[1], config.JWT_SECRET);
  } catch (error) {
    return res.status(401).json({ error: "Token invalide ou expiré" });
  }

  try {
    const user = await loadCurrentUser(decoded.id);
    if (!user) {
      return res
        .status(401)
        .json({ error: "Compte introuvable ou désactivé" });
    }
    req.user = user;
    next();
  } catch (error) {
    console.error("Erreur authJWT :", error);
    res.status(500).json({ error: "Erreur d'authentification" });
  }
};
