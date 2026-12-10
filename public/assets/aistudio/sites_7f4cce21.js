// ---------------------------------------------------------------
// routes/sites.js : les sites (agences) d'une entreprise
// ---------------------------------------------------------------
const express = require("express");
const { getDB, generateId } = require("../db");
const { oid, text, optText } = require("../utils");
const { logAction } = require("../services/logger");
const requirePermission = require("../middleware/permissions");
const { scopeWhere, canManageEntreprise, canSite } = require("../middleware/scope");

const router = express.Router();

function parseOptionalFloat(val) {
  if (val === undefined || val === null || val === "") return { ok: true, value: null };
  const n = Number(val);
  return Number.isFinite(n) ? { ok: true, value: n } : { ok: false };
}

function parseOptionalInt(val, defaultVal = null) {
  if (val === undefined || val === null || val === "") return { ok: true, value: defaultVal };
  const n = parseInt(val, 10);
  return Number.isFinite(n) && n >= 0 ? { ok: true, value: n } : { ok: false };
}

// POST /api/sites  { entreprise_id, nom, adresse?, ville?, pays?, latitude?, longitude?, rayon_metres? }
router.post("/sites", requirePermission("gerer_sites", 2), async (req, res) => {
  try {
    const entrepriseId = oid(req.body.entreprise_id);
    const nom = text(req.body.nom, 120);
    const adresse = optText(req.body.adresse, 200);
    const ville = optText(req.body.ville, 80);
    const pays = optText(req.body.pays, 80);

    const latParsed = parseOptionalFloat(req.body.latitude);
    const lngParsed = parseOptionalFloat(req.body.longitude);
    const rayonParsed = parseOptionalInt(req.body.rayon_metres, 100);

    if (!entrepriseId)
      return res.status(400).json({ error: "entreprise_id invalide" });
    if (!nom)
      return res.status(400).json({ error: "nom requis (1 à 120 caractères)" });
    if (adresse === null || ville === null || pays === null)
      return res.status(400).json({ error: "adresse, ville ou pays invalide" });
    if (!latParsed.ok || !lngParsed.ok || !rayonParsed.ok)
      return res.status(400).json({ error: "coordonnées GPS ou rayon_metres invalide" });

    const latitude = latParsed.value;
    const longitude = lngParsed.value;
    const rayonMetres = rayonParsed.value;

    // Créer un site engage toute l'entreprise : périmètre "entreprise" requis
    if (!canManageEntreprise(req.user.scope, entrepriseId)) {
      return res
        .status(403)
        .json({ error: "Cette entreprise est hors de votre périmètre" });
    }

    const checkEnt = await getDB().execute({
      sql: "SELECT id FROM entreprises WHERE id = ? AND statut = 'actif'",
      args: [entrepriseId],
    });
    if (!checkEnt.rows[0])
      return res
        .status(404)
        .json({ error: "entreprise introuvable ou archivée" });

    const id = generateId();
    const creeLe = new Date().toISOString();

    await getDB().execute({
      sql: `INSERT INTO sites (id, entreprise_id, nom, adresse, ville, pays, latitude, longitude, rayon_metres, statut, cree_le) 
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'actif', ?)`,
      args: [
        id,
        entrepriseId,
        nom,
        adresse || null,
        ville || null,
        pays || "Burkina Faso",
        latitude,
        longitude,
        rayonMetres,
        creeLe,
      ],
    });

    await logAction({
      utilisateurId: req.user.id,
      entrepriseId,
      action: "create_site",
      details: { site_id: id, nom },
      ip: req.ip,
    });

    res.status(201).json({
      id,
      entreprise_id: entrepriseId,
      nom,
      adresse: adresse || null,
      ville: ville || null,
      pays: pays || "Burkina Faso",
      latitude,
      longitude,
      rayon_metres: rayonMetres,
      statut: "actif",
      cree_le: creeLe,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Erreur d'écriture" });
  }
});

// GET /api/sites?entreprise_id=...&tous=1 : limité au périmètre (pour un site, la colonne est "id")
router.get("/sites", async (req, res) => {
  try {
    let sql = "SELECT * FROM sites";
    const args = [];
    const conditions = [];

    const sc = scopeWhere(req.user.scope, { ent: "entreprise_id", site: "id" });
    if (sc.clause) {
      conditions.push(sc.clause);
      args.push(...sc.args);
    }

    if (req.query.entreprise_id) {
      const id = oid(req.query.entreprise_id);
      if (!id) return res.status(400).json({ error: "entreprise_id invalide" });
      conditions.push("entreprise_id = ?");
      args.push(id);
    }

    if (!req.query.tous) {
      conditions.push("statut = 'actif'");
    }

    if (conditions.length > 0) {
      sql += " WHERE " + conditions.join(" AND ");
    }
    sql += " ORDER BY nom ASC";

    const result = await getDB().execute({ sql, args });
    res.json(result.rows);
  } catch (error) {
    res.status(500).json({ error: "Erreur de lecture" });
  }
});

// GET /api/sites/:id
router.get("/sites/:id", async (req, res) => {
  try {
    const id = oid(req.params.id);
    if (!id) return res.status(400).json({ error: "identifiant invalide" });

    const resSite = await getDB().execute({
      sql: "SELECT * FROM sites WHERE id = ?",
      args: [id],
    });
    const site = resSite.rows[0];
    if (!site) return res.status(404).json({ error: "site introuvable" });

    if (!canSite(req.user.scope, site.entreprise_id, site.id)) {
      return res
        .status(403)
        .json({ error: "Ce site est hors de votre périmètre" });
    }

    res.json(site);
  } catch (error) {
    res.status(500).json({ error: "Erreur de lecture" });
  }
});

// PUT /api/sites/:id
router.put(
  "/sites/:id",
  requirePermission("gerer_sites", 2),
  async (req, res) => {
    try {
      const id = oid(req.params.id);
      if (!id) return res.status(400).json({ error: "identifiant invalide" });

      const check = await getDB().execute({
        sql: "SELECT * FROM sites WHERE id = ?",
        args: [id],
      });
      const site = check.rows[0];
      if (!site) return res.status(404).json({ error: "site introuvable" });

      if (!canManageEntreprise(req.user.scope, site.entreprise_id)) {
        return res
          .status(403)
          .json({ error: "Ce site est hors de votre périmètre" });
      }

      const setClauses = [];
      const args = [];

      if (req.body.nom !== undefined) {
        const v = text(req.body.nom, 120);
        if (!v) return res.status(400).json({ error: "nom invalide" });
        setClauses.push("nom = ?");
        args.push(v);
      }

      for (const [champ, max] of [
        ["adresse", 200],
        ["ville", 80],
        ["pays", 80],
      ]) {
        if (req.body[champ] !== undefined) {
          const v = optText(req.body[champ], max);
          if (v === null)
            return res.status(400).json({ error: `${champ} invalide` });
          setClauses.push(`${champ} = ?`);
          args.push(v || null);
        }
      }

      if (req.body.latitude !== undefined) {
        const p = parseOptionalFloat(req.body.latitude);
        if (!p.ok) return res.status(400).json({ error: "latitude invalide" });
        setClauses.push("latitude = ?");
        args.push(p.value);
      }
      if (req.body.longitude !== undefined) {
        const p = parseOptionalFloat(req.body.longitude);
        if (!p.ok) return res.status(400).json({ error: "longitude invalide" });
        setClauses.push("longitude = ?");
        args.push(p.value);
      }
      if (req.body.rayon_metres !== undefined) {
        const p = parseOptionalInt(req.body.rayon_metres, 100);
        if (!p.ok) return res.status(400).json({ error: "rayon_metres invalide" });
        setClauses.push("rayon_metres = ?");
        args.push(p.value);
      }
      if (req.body.statut !== undefined) {
        if (!["actif", "archive"].includes(req.body.statut))
          return res.status(400).json({ error: "statut : 'actif' ou 'archive'" });
        setClauses.push("statut = ?");
        args.push(req.body.statut);
      }

      if (!setClauses.length)
        return res.status(400).json({ error: "rien à modifier" });

      setClauses.push("modifie_le = ?");
      args.push(new Date().toISOString());
      args.push(id);

      await getDB().execute({
        sql: `UPDATE sites SET ${setClauses.join(", ")} WHERE id = ?`,
        args,
      });

      await logAction({
        utilisateurId: req.user.id,
        entrepriseId: site.entreprise_id,
        action: "update_site",
        details: { site_id: id, champs: Object.keys(req.body) },
        ip: req.ip,
      });

      const updated = await getDB().execute({
        sql: "SELECT * FROM sites WHERE id = ?",
        args: [id],
      });
      res.json(updated.rows[0]);
    } catch (error) {
      res.status(500).json({ error: "Erreur d'écriture" });
    }
  },
);

// DELETE /api/sites/:id : ARCHIVE
router.delete(
  "/sites/:id",
  requirePermission("gerer_sites", 2),
  async (req, res) => {
    try {
      const id = oid(req.params.id);
      if (!id) return res.status(400).json({ error: "identifiant invalide" });

      const check = await getDB().execute({
        sql: "SELECT entreprise_id FROM sites WHERE id = ?",
        args: [id],
      });
      const site = check.rows[0];
      if (!site) return res.status(404).json({ error: "site introuvable" });

      if (!canManageEntreprise(req.user.scope, site.entreprise_id)) {
        return res
          .status(403)
          .json({ error: "Ce site est hors de votre périmètre" });
      }

      await getDB().execute({
        sql: "UPDATE sites SET statut = 'archive', archive_le = ? WHERE id = ?",
        args: [new Date().toISOString(), id],
      });

      await logAction({
        utilisateurId: req.user.id,
        entrepriseId: site.entreprise_id,
        action: "archive_site",
        details: { site_id: id },
        ip: req.ip,
      });

      res.json({ success: true, statut: "archive" });
    } catch (error) {
      res.status(500).json({ error: "Erreur d'écriture" });
    }
  },
);

module.exports = router;
