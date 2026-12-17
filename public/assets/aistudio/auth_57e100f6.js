// routes/auth.js
const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const crypto = require("crypto");
const nodemailer = require("nodemailer");
const { getDB, generateId } = require("../db");
const { text, oid } = require("../utils");
const config = require("../config");
const authJWT = require("../middleware/authJWT");
const authHybrid = require("../middleware/authHybrid");
const requirePermission = require("../middleware/permissions");
const { canManageEntreprise } = require("../middleware/scope");
const { logAction } = require("../services/logger");

const router = express.Router();

// Configuration de l'envoi d'email
const transporter = nodemailer.createTransport({
  service: "gmail",
  auth: {
    user: config.EMAIL_USER,
    pass: config.EMAIL_PASS,
  },
});

// --- POST /api/auth/setup --- (amorçage unique du premier superadmin si la base est vide)
router.post("/auth/setup", async (req, res) => {
  try {
    const countRes = await getDB().execute("SELECT COUNT(*) as count FROM utilisateurs");
    if (countRes.rows[0].count > 0) {
      return res.status(403).json({ error: "Initialisation déjà effectuée" });
    }

    const email = text(req.body.email, 120);
    const password = text(req.body.password, 100);
    if (!email) return res.status(400).json({ error: "Email requis" });
    if (!password || password.length < 8) {
      return res
        .status(400)
        .json({ error: "Mot de passe requis (8 caractères minimum)" });
    }

    const salt = await bcrypt.genSalt(10);
    const password_hash = await bcrypt.hash(password, salt);
    const id = generateId();
    const creeLe = new Date().toISOString();

    await getDB().execute({
      sql: `INSERT INTO utilisateurs (id, email, password_hash, role, entreprise_id, portee, statut, cree_le)
            VALUES (?, ?, ?, 'superadmin', NULL, 'entreprise', 'actif', ?)`,
      args: [id, email, password_hash, creeLe],
    });

    const token = jwt.sign(
      { id, email, role: "superadmin", entreprise_id: null },
      config.JWT_SECRET,
      { expiresIn: config.JWT_EXPIRES_IN },
    );
    const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
    await getDB().execute({
      sql: `INSERT INTO sessions (id, utilisateur_id, token_hash, device_info, expire_le, cree_le)
            VALUES (?, ?, ?, ?, ?, ?)`,
      args: [
        generateId(),
        id,
        tokenHash,
        req.headers["user-agent"] || "Setup",
        new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
        creeLe,
      ],
    });

    await logAction({
      utilisateurId: id,
      action: "setup_superadmin",
      details: { email },
      ip: req.ip,
    });

    res.status(201).json({
      success: true,
      message: "Premier superadmin créé",
      token,
      user: { id, email, role: "superadmin", entreprise_id: null },
    });
  } catch (error) {
    console.error("Erreur /auth/setup :", error);
    res.status(500).json({ error: "Erreur lors de l'initialisation" });
  }
});

// --- POST /api/auth/register --- (superadmin ou compte avec droit creer_comptes)
router.post(
  "/auth/register",
  authHybrid,
  requirePermission("creer_comptes", 2),
  async (req, res) => {
    try {
      const email = text(req.body.email, 120);
      const password = text(req.body.password, 100);
      const role = req.body.role || "employe";
      const entreprise_id = oid(req.body.entreprise_id);
      const portee = req.body.portee || "entreprise";

      if (!email) return res.status(400).json({ error: "Email requis" });
      if (!password || password.length < 8)
        return res
          .status(400)
          .json({ error: "Mot de passe requis (8 caractères minimum)" });
      if (
        !["superadmin", "admin", "rh", "technicien", "employe"].includes(role)
      ) {
        return res.status(400).json({ error: "Rôle invalide" });
      }
      if (!["entreprise", "sites"].includes(portee)) {
        return res.status(400).json({ error: "Portée invalide ('entreprise' ou 'sites')" });
      }

      // Seul un superadmin peut créer un superadmin ou un technicien global
      if (
        req.user.role !== "superadmin" &&
        ["superadmin", "technicien"].includes(role)
      ) {
        return res.status(403).json({
          error: "Seul un superadmin peut créer ce rôle",
        });
      }

      // admin, rh et employé doivent appartenir à une entreprise
      if (["admin", "rh", "employe"].includes(role)) {
        if (!entreprise_id)
          return res
            .status(400)
            .json({ error: "entreprise_id requis pour ce rôle" });

        if (!canManageEntreprise(req.user.scope, entreprise_id)) {
          return res.status(403).json({
            error: "Cette entreprise est hors de votre périmètre",
          });
        }

        const ent = await getDB().execute({
          sql: "SELECT id FROM entreprises WHERE id = ? AND statut = 'actif'",
          args: [entreprise_id],
        });
        if (!ent.rows[0])
          return res
            .status(404)
            .json({ error: "Entreprise introuvable ou archivée" });
      }

      const check = await getDB().execute({
        sql: "SELECT id FROM utilisateurs WHERE email = ? COLLATE NOCASE",
        args: [email],
      });
      if (check.rows[0])
        return res.status(409).json({ error: "Cet email est déjà utilisé" });

      const salt = await bcrypt.genSalt(10);
      const password_hash = await bcrypt.hash(password, salt);

      const id = generateId();
      const creeLe = new Date().toISOString();

      await getDB().execute({
        sql: `INSERT INTO utilisateurs (id, email, password_hash, role, entreprise_id, portee, statut, cree_le)
              VALUES (?, ?, ?, ?, ?, ?, 'actif', ?)`,
        args: [id, email, password_hash, role, entreprise_id || null, portee, creeLe],
      });

      // Log : on trace QUI a créé le compte
      await logAction({
        utilisateurId: req.user.id,
        entrepriseId: entreprise_id,
        action: "register",
        details: { email, role, portee, nouvel_utilisateur_id: id },
        ip: req.ip,
      });

      res
        .status(201)
        .json({ success: true, message: "Utilisateur créé", id, email, role, portee });
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: "Erreur lors de l'inscription" });
    }
  },
);

// --- POST /api/auth/login ---
router.post("/auth/login", async (req, res) => {
  try {
    const email = text(req.body.email, 120);
    const password = text(req.body.password, 100);

    if (!email || !password)
      return res.status(400).json({ error: "Email et mot de passe requis" });

    const result = await getDB().execute({
      sql: "SELECT * FROM utilisateurs WHERE email = ? COLLATE NOCASE",
      args: [email],
    });
    const user = result.rows[0];
    if (!user)
      return res.status(401).json({ error: "Email ou mot de passe incorrect" });

    const isMatch = await bcrypt.compare(password, user.password_hash);
    if (!isMatch)
      return res.status(401).json({ error: "Email ou mot de passe incorrect" });

    if (user.statut === "desactive")
      return res.status(403).json({ error: "Compte désactivé" });

    const token = jwt.sign(
      {
        id: user.id,
        email: user.email,
        role: user.role,
        entreprise_id: user.entreprise_id,
      },
      config.JWT_SECRET,
      { expiresIn: config.JWT_EXPIRES_IN },
    );

    // --- PHASE 2 : Enregistrement de la session ---
    const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
    await getDB().execute({
      sql: `INSERT INTO sessions (id, utilisateur_id, token_hash, device_info, expire_le, cree_le) 
            VALUES (?, ?, ?, ?, ?, ?)`,
      args: [
        generateId(),
        user.id,
        tokenHash,
        req.headers["user-agent"] || "Inconnu",
        new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(), // 7 jours
        new Date().toISOString(),
      ],
    });

    // Log de connexion
    await logAction({
      utilisateurId: user.id,
      action: "login",
      details: { email: user.email, role: user.role },
      ip: req.ip,
    });

    res.json({
      success: true,
      token,
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
        entreprise_id: user.entreprise_id,
      },
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Erreur lors de la connexion" });
  }
});

// --- POST /api/auth/logout ---
router.post("/auth/logout", authJWT, async (req, res) => {
  try {
    const token = req.headers.authorization?.split(" ")[1];
    if (token) {
      const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
      await getDB().execute({
        sql: "DELETE FROM sessions WHERE token_hash = ?",
        args: [tokenHash],
      });
    }

    await logAction({
      utilisateurId: req.user.id,
      action: "logout",
      ip: req.ip,
    });

    res.json({ success: true, message: "Déconnecté avec succès" });
  } catch (error) {
    res.status(500).json({ error: "Erreur lors de la déconnexion" });
  }
});

// --- PUT /api/auth/change-password ---
router.put("/auth/change-password", authJWT, async (req, res) => {
  try {
    const userId = req.user.id;
    const oldPassword = text(req.body.old_password, 100);
    const newPassword = text(req.body.new_password, 100);

    if (!oldPassword || !newPassword) {
      return res
        .status(400)
        .json({ error: "Ancien et nouveau mot de passe requis" });
    }
    if (newPassword.length < 8) {
      return res
        .status(400)
        .json({ error: "Nouveau mot de passe requis (8 caractères minimum)" });
    }

    const result = await getDB().execute({
      sql: "SELECT password_hash FROM utilisateurs WHERE id = ?",
      args: [userId],
    });
    const user = result.rows[0];
    if (!user)
      return res.status(404).json({ error: "Utilisateur introuvable" });

    const isMatch = await bcrypt.compare(oldPassword, user.password_hash);
    if (!isMatch)
      return res.status(401).json({ error: "Ancien mot de passe incorrect" });

    const salt = await bcrypt.genSalt(10);
    const newHash = await bcrypt.hash(newPassword, salt);

    await getDB().execute({
      sql: "UPDATE utilisateurs SET password_hash = ? WHERE id = ?",
      args: [newHash, userId],
    });

    // Révoquer toutes les autres sessions actives
    if (req.tokenHash) {
      await getDB().execute({
        sql: "DELETE FROM sessions WHERE utilisateur_id = ? AND token_hash != ?",
        args: [userId, req.tokenHash],
      });
    }

    // Log de changement de mot de passe
    await logAction({
      utilisateurId: userId,
      action: "change_password",
      ip: req.ip,
    });

    res.json({ success: true, message: "Mot de passe mis à jour" });
  } catch (error) {
    res
      .status(500)
      .json({ error: "Erreur lors du changement de mot de passe" });
  }
});

// --- POST /api/auth/forgot-password ---
router.post("/auth/forgot-password", async (req, res) => {
  try {
    const email = text(req.body.email, 120);
    if (!email) return res.status(400).json({ error: "Email requis" });

    const result = await getDB().execute({
      sql: "SELECT id FROM utilisateurs WHERE email = ? COLLATE NOCASE",
      args: [email],
    });
    const user = result.rows[0];

    if (!user)
      return res.json({
        success: true,
        message: "Si cet email existe, un code a été envoyé.",
      });

    const code = crypto.randomInt(100000, 1000000).toString();
    const expires = new Date(Date.now() + 15 * 60 * 1000).toISOString();

    await getDB().execute({
      sql: "UPDATE utilisateurs SET reset_code = ?, reset_expires = ? WHERE id = ?",
      args: [code, expires, user.id],
    });

    if (
      !config.EMAIL_USER ||
      config.EMAIL_USER === "ton.email@gmail.com" ||
      !config.EMAIL_PASS ||
      config.EMAIL_PASS === "ton_mot_de_passe_application"
    ) {
      return res.status(503).json({
        error: "Service d'envoi d'email non configuré sur le serveur",
      });
    }

    await transporter.sendMail({
      from: '"TalentSphere" <' + config.EMAIL_USER + ">",
      to: email,
      subject: "Réinitialisation de votre mot de passe",
      text: `Votre code de réinitialisation est : ${code}. Il expire dans 15 minutes.`,
    });

    // Log de demande de réinitialisation
    await logAction({
      utilisateurId: user.id,
      action: "forgot_password",
      details: { email },
      ip: req.ip,
    });

    res.json({ success: true, message: "Code envoyé par email" });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Erreur lors de l'envoi de l'email" });
  }
});

// --- POST /api/auth/reset-password ---
router.post("/auth/reset-password", async (req, res) => {
  try {
    const email = text(req.body.email, 120);
    const code = text(req.body.code, 10);
    const newPassword = text(req.body.new_password, 100);

    if (!email || !code || !newPassword) {
      return res
        .status(400)
        .json({ error: "Email, code et nouveau mot de passe requis" });
    }
    if (newPassword.length < 8) {
      return res
        .status(400)
        .json({ error: "Nouveau mot de passe requis (8 caractères minimum)" });
    }

    const result = await getDB().execute({
      sql: "SELECT id, reset_code, reset_expires FROM utilisateurs WHERE email = ? COLLATE NOCASE",
      args: [email],
    });
    const user = result.rows[0];

    if (!user || !user.reset_code)
      return res.status(400).json({ error: "Code invalide" });
    if (user.reset_code !== code)
      return res.status(400).json({ error: "Code invalide" });

    const now = new Date().toISOString();
    if (now > user.reset_expires)
      return res.status(400).json({ error: "Code expiré" });

    const salt = await bcrypt.genSalt(10);
    const newHash = await bcrypt.hash(newPassword, salt);

    await getDB().execute({
      sql: "UPDATE utilisateurs SET password_hash = ?, reset_code = NULL, reset_expires = NULL WHERE id = ?",
      args: [newHash, user.id],
    });

    // Révoquer toutes les sessions existantes
    await getDB().execute({
      sql: "DELETE FROM sessions WHERE utilisateur_id = ?",
      args: [user.id],
    });

    // Log de réinitialisation
    await logAction({
      utilisateurId: user.id,
      action: "reset_password",
      ip: req.ip,
    });

    res.json({
      success: true,
      message: "Mot de passe réinitialisé avec succès",
    });
  } catch (error) {
    res.status(500).json({ error: "Erreur lors de la réinitialisation" });
  }
});

// ==========================================================
// ROUTE : Permissions effectives (rôle + surcharges)
// ==========================================================
router.get("/auth/me/permissions", authJWT, async (req, res) => {
  try {
    const userId = req.user.id;
    const role = req.user.role;

    // Superadmin : tout
    if (role === "superadmin") {
      const allPerms = await getDB().execute(
        "SELECT DISTINCT permission FROM role_permissions",
      );
      return res.json({
        role,
        permissions: Object.fromEntries(
          allPerms.rows.map((r) => [r.permission, 2]),
        ),
      });
    }

    // 1. Permissions du rôle
    const resRolePerms = await getDB().execute({
      sql: "SELECT permission, actif FROM role_permissions WHERE role = ?",
      args: [role],
    });

    // 2. Surcharges individuelles
    const resOverrides = await getDB().execute({
      sql: "SELECT permission, actif FROM utilisateur_permissions WHERE utilisateur_id = ?",
      args: [userId],
    });

    // 3. Fusionner
    const permissions = {};
    for (const rp of resRolePerms.rows) permissions[rp.permission] = rp.actif;
    for (const ov of resOverrides.rows) permissions[ov.permission] = ov.actif;

    res.json({ role, permissions });
  } catch (error) {
    res.status(500).json({ error: "Erreur de lecture des permissions" });
  }
});

// ==========================================================
// ROUTE : Modules activés pour l'entreprise de l'utilisateur
// ==========================================================
router.get("/auth/me/modules", authJWT, async (req, res) => {
  try {
    if (["superadmin", "technicien"].includes(req.user.role)) {
      const allModules = await getDB().execute(
        "SELECT code FROM modules WHERE actif = 1",
      );
      return res.json({ modules: allModules.rows.map((m) => m.code) });
    }

    const result = await getDB().execute({
      sql: `SELECT module_code FROM entreprise_modules 
            WHERE entreprise_id = ? AND date_desactivation IS NULL`,
      args: [req.user.entreprise_id],
    });

    res.json({ modules: result.rows.map((m) => m.module_code) });
  } catch (error) {
    res.status(500).json({ error: "Erreur de lecture des modules" });
  }
});

// ==========================================================
// ROUTE : Profil complet de l'utilisateur connecté
// Renvoie : user, permissions, modules, sites_autorises, entreprises_confiees
// ==========================================================
router.get("/auth/me", authJWT, async (req, res) => {
  try {
    const userId = req.user.id;

    // 1. Infos fraîches depuis la base
    const resUser = await getDB().execute({
      sql: "SELECT id, email, role, entreprise_id, portee, statut FROM utilisateurs WHERE id = ?",
      args: [userId],
    });
    const user = resUser.rows[0];
    if (!user)
      return res.status(404).json({ error: "Utilisateur introuvable" });
    if (user.statut === "desactive")
      return res.status(403).json({ error: "Compte désactivé" });

    // 2. Permissions effectives (rôle + surcharges individuelles)
    const permissions = {};
    if (user.role === "superadmin") {
      const allPerms = await getDB().execute(
        "SELECT DISTINCT permission FROM role_permissions",
      );
      allPerms.rows.forEach((r) => {
        permissions[r.permission] = 2;
      });
    } else {
      const resRolePerms = await getDB().execute({
        sql: "SELECT permission, actif FROM role_permissions WHERE role = ?",
        args: [user.role],
      });
      resRolePerms.rows.forEach((rp) => {
        permissions[rp.permission] = rp.actif;
      });

      const resOverrides = await getDB().execute({
        sql: "SELECT permission, actif FROM utilisateur_permissions WHERE utilisateur_id = ?",
        args: [userId],
      });
      resOverrides.rows.forEach((ov) => {
        permissions[ov.permission] = ov.actif;
      });
    }

    // 3. Modules : superadmin et technicien (rôles globaux) voient tout le catalogue
    let modules = [];
    if (["superadmin", "technicien"].includes(user.role)) {
      const allMods = await getDB().execute(
        "SELECT code FROM modules WHERE actif = 1",
      );
      modules = allMods.rows.map((m) => m.code);
    } else if (user.entreprise_id) {
      const resMods = await getDB().execute({
        sql: "SELECT module_code FROM entreprise_modules WHERE entreprise_id = ? AND date_desactivation IS NULL",
        args: [user.entreprise_id],
      });
      modules = resMods.rows.map((m) => m.module_code);
    }

    // 4. Sites autorisés (portée = 'sites')
    let sites_autorises = [];
    if (user.portee === "sites") {
      const resSites = await getDB().execute({
        sql: "SELECT site_id FROM utilisateur_sites WHERE utilisateur_id = ?",
        args: [userId],
      });
      sites_autorises = resSites.rows.map((s) => s.site_id);
    }

    // 5. Entreprises confiées (technicien)
    let entreprises_confiees = [];
    if (user.role === "technicien") {
      const resEnt = await getDB().execute({
        sql: "SELECT entreprise_id FROM utilisateur_entreprises WHERE utilisateur_id = ?",
        args: [userId],
      });
      entreprises_confiees = resEnt.rows.map((e) => e.entreprise_id);
    }

    res.json({
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
        entreprise_id: user.entreprise_id,
        portee: user.portee || "entreprise",
      },
      permissions,
      modules,
      sites_autorises,
      entreprises_confiees,
    });
  } catch (error) {
    console.error("Erreur /auth/me :", error);
    res.status(500).json({ error: "Erreur lors de la récupération du profil" });
  }
});

// ==========================================================
// ROUTE : Portée seule (sites et entreprises accessibles)
// ==========================================================
router.get("/auth/me/scope", authJWT, async (req, res) => {
  try {
    const userId = req.user.id;
    const role = req.user.role;

    if (role === "superadmin") {
      return res.json({ portee: "entreprise", sites: [], entreprises: [] });
    }

    const resUser = await getDB().execute({
      sql: "SELECT portee, entreprise_id FROM utilisateurs WHERE id = ?",
      args: [userId],
    });
    const user = resUser.rows[0];
    if (!user)
      return res.status(404).json({ error: "Utilisateur introuvable" });

    let sites = [];
    if (user.portee === "sites") {
      const resSites = await getDB().execute({
        sql: "SELECT site_id FROM utilisateur_sites WHERE utilisateur_id = ?",
        args: [userId],
      });
      sites = resSites.rows.map((s) => s.site_id);
    }

    let entreprises = [];
    if (role === "technicien") {
      const resEnt = await getDB().execute({
        sql: "SELECT entreprise_id FROM utilisateur_entreprises WHERE utilisateur_id = ?",
        args: [userId],
      });
      entreprises = resEnt.rows.map((e) => e.entreprise_id);
    }

    res.json({
      portee: user.portee || "entreprise",
      entreprise_id: user.entreprise_id,
      sites,
      entreprises,
    });
  } catch (error) {
    console.error("Erreur /auth/me/scope :", error);
    res.status(500).json({ error: "Erreur de lecture de la portée" });
  }
});

module.exports = router;
