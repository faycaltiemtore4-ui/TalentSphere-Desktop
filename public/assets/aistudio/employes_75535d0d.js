// ---------------------------------------------------------------
// routes/employes.js : les employés (une personne = un document, jusqu'à 5 doigts)
// ---------------------------------------------------------------
const express = require("express");
const { getDB, generateId } = require("../db");
const { MAX_FINGERS, ENROLL_TTL_MS } = require("../config");
const { oid, text, optText, fingerHash, paging } = require("../utils");
const mqttClient = require("../mqtt");
const crypto = require("crypto");
const requirePermission = require("../middleware/requirePermission");
const requireModule = require("../middleware/requireModule");
const requireScope = require("../middleware/requireScope");

const router = express.Router();

// Vérifie qu'un site existe, est actif et appartient bien à l'entreprise.
async function verifierSite(siteId, entrepriseId) {
  const res = await getDB().execute({
    sql: "SELECT entreprise_id, statut FROM sites WHERE id = ?",
    args: [siteId],
  });
  const site = res.rows[0];
  if (!site || site.statut !== "actif") return "site introuvable ou archivé";
  if (String(site.entreprise_id) !== String(entrepriseId))
    return "ce site n'appartient pas à cette entreprise";
  return null;
}

// POST /api/employes
router.post(
  "/employes",
  requirePermission("gerer_employes", 2),
  requireScope(),
  async (req, res) => {
    try {
      const entrepriseId = oid(req.body.entreprise_id);
      const nom = text(req.body.nom, 80);
      const prenom = optText(req.body.prenom, 80);
      const matricule = optText(req.body.matricule, 40);
      const poste = optText(req.body.poste, 80);
      // Nouveaux champs Phase 1
      const email = optText(req.body.email, 120);
      const telephone = optText(req.body.telephone, 30);
      const dateEmbauche = optText(req.body.date_embauche, 10);
      const typeContrat = optText(req.body.type_contrat, 20);

      if (!entrepriseId)
        return res.status(400).json({ error: "entreprise_id invalide" });
      if (!nom)
        return res
          .status(400)
          .json({ error: "nom requis (1 à 80 caractères)" });

      // Vérifier l'entreprise
      const checkEnt = await getDB().execute({
        sql: "SELECT id FROM entreprises WHERE id = ? AND statut = 'actif'",
        args: [entrepriseId],
      });
      if (!checkEnt.rows[0])
        return res
          .status(404)
          .json({ error: "entreprise introuvable ou archivée" });

      // Vérifier le site (si fourni)
      let siteId = null;
      if (req.body.site_id) {
        siteId = oid(req.body.site_id);
        if (!siteId) return res.status(400).json({ error: "site_id invalide" });
        // ... ta logique de vérification du site ...
      }

      const id = generateId();
      const creeLe = new Date().toISOString();

      await getDB().execute({
        sql: `INSERT INTO employes (id, entreprise_id, site_id, nom, prenom, matricule, poste, email, telephone, date_embauche, type_contrat, statut, cree_le) 
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'actif', ?)`,
        args: [
          id,
          entrepriseId,
          siteId,
          nom,
          prenom || "",
          matricule || null,
          poste || null,
          email || null,
          telephone || null,
          dateEmbauche || null,
          typeContrat || null,
          creeLe,
        ],
      });

      // Logger l'action
      const { logAction } = require("../services/logger");
      await logAction({
        utilisateurId: req.user?.id || null,
        entrepriseId,
        action: "create_employe",
        details: { nom, prenom, matricule },
        ip: req.ip,
      });

      res.status(201).json({
        id,
        entreprise_id: entrepriseId,
        site_id: siteId,
        nom,
        prenom: prenom || "",
        matricule: matricule || null,
        poste: poste || null,
        email: email || null,
        telephone: telephone || null,
        date_embauche: dateEmbauche || null,
        type_contrat: typeContrat || null,
        statut: "actif",
        cree_le: creeLe,
      });
    } catch (error) {
      if (
        error.message &&
        error.message.includes(
          "UNIQUE constraint failed: employes.entreprise_id, employes.matricule",
        )
      ) {
        return res
          .status(409)
          .json({ error: "ce matricule existe déjà dans cette entreprise" });
      }
      console.error(error);
      res.status(500).json({ error: "Erreur d'écriture" });
    }
  },
);

// GET /api/employes
router.get("/employes", async (req, res) => {
  try {
    let sql = "SELECT * FROM employes";
    const args = [];
    const conditions = [];

    if (req.query.entreprise_id) {
      const id = oid(req.query.entreprise_id);
      if (!id) return res.status(400).json({ error: "entreprise_id invalide" });
      conditions.push("entreprise_id = ?");
      args.push(id);
    }
    if (req.query.site_id) {
      const id = oid(req.query.site_id);
      if (!id) return res.status(400).json({ error: "site_id invalide" });
      conditions.push("site_id = ?");
      args.push(id);
    }
    const statut = req.query.statut || "actif";
    if (statut !== "tous") {
      conditions.push("statut = ?");
      args.push(statut);
    }

    if (conditions.length > 0) {
      sql += " WHERE " + conditions.join(" AND ");
    }
    sql += " ORDER BY nom ASC";

    const { limit, skip } = paging(req.query);
    sql += " LIMIT ? OFFSET ?";
    args.push(limit, skip);

    const result = await getDB().execute({ sql, args });
    res.json(result.rows);
  } catch (error) {
    res.status(500).json({ error: "Erreur de lecture" });
  }
});

// GET /api/employes/:id (avec ses doigts)
router.get("/employes/:id", async (req, res) => {
  try {
    const id = oid(req.params.id);
    if (!id) return res.status(400).json({ error: "identifiant invalide" });

    const resEmp = await getDB().execute({
      sql: "SELECT * FROM employes WHERE id = ?",
      args: [id],
    });
    const e = resEmp.rows[0];
    if (!e) return res.status(404).json({ error: "employé introuvable" });

    const resEmpreintes = await getDB().execute({
      sql: "SELECT * FROM empreintes WHERE employe_id = ? ORDER BY cree_le ASC",
      args: [id],
    });

    res.json({ ...e, empreintes: resEmpreintes.rows });
  } catch (error) {
    res.status(500).json({ error: "Erreur de lecture" });
  }
});

// PUT /api/employes/:id
router.put("/employes/:id", async (req, res) => {
  try {
    const id = oid(req.params.id);
    if (!id) return res.status(400).json({ error: "identifiant invalide" });

    const resEmp = await getDB().execute({
      sql: "SELECT * FROM employes WHERE id = ?",
      args: [id],
    });
    const e = resEmp.rows[0];
    if (!e) return res.status(404).json({ error: "employé introuvable" });

    const setClauses = [];
    const args = [];

    if (req.body.nom !== undefined) {
      const v = text(req.body.nom, 80);
      if (!v) return res.status(400).json({ error: "nom invalide" });
      setClauses.push("nom = ?");
      args.push(v);
    }
    if (req.body.prenom !== undefined) {
      const v = optText(req.body.prenom, 80);
      if (v === null) return res.status(400).json({ error: "prenom invalide" });
      setClauses.push("prenom = ?");
      args.push(v || "");
    }
    if (req.body.poste !== undefined) {
      const v = optText(req.body.poste, 80);
      if (v === null) return res.status(400).json({ error: "poste invalide" });
      setClauses.push("poste = ?");
      args.push(v || null);
    }
    if (req.body.matricule !== undefined) {
      const v = optText(req.body.matricule, 40);
      if (v === null)
        return res.status(400).json({ error: "matricule invalide" });
      setClauses.push("matricule = ?");
      args.push(v || null);
    }
    if (req.body.site_id !== undefined) {
      if (req.body.site_id === null || req.body.site_id === "") {
        setClauses.push("site_id = ?");
        args.push(null);
      } else {
        const siteId = oid(req.body.site_id);
        if (!siteId) return res.status(400).json({ error: "site_id invalide" });
        const err = await verifierSite(siteId, e.entreprise_id);
        if (err) return res.status(404).json({ error: err });
        setClauses.push("site_id = ?");
        args.push(siteId);
      }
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
    args.push(id); // WHERE

    await getDB().execute({
      sql: `UPDATE employes SET ${setClauses.join(", ")} WHERE id = ?`,
      args,
    });

    const resUpdated = await getDB().execute({
      sql: "SELECT * FROM employes WHERE id = ?",
      args: [id],
    });
    res.json(resUpdated.rows[0]);
  } catch (error) {
    if (
      error.message &&
      error.message.includes(
        "UNIQUE constraint failed: employes.entreprise_id, employes.matricule",
      )
    ) {
      return res
        .status(409)
        .json({ error: "ce matricule existe déjà dans cette entreprise" });
    }
    res.status(500).json({ error: "Erreur d'écriture" });
  }
});

// DELETE /api/employes/:id : ARCHIVE
router.delete("/employes/:id", async (req, res) => {
  try {
    const id = oid(req.params.id);
    if (!id) return res.status(400).json({ error: "identifiant invalide" });

    const archiveLe = new Date().toISOString();
    const result = await getDB().execute({
      sql: "UPDATE employes SET statut = 'archive', archive_le = ? WHERE id = ?",
      args: [archiveLe, id],
    });

    if (result.rowsAffected === 0)
      return res.status(404).json({ error: "employé introuvable" });
    res.json({ success: true, statut: "archive" });
  } catch (error) {
    res.status(500).json({ error: "Erreur d'écriture" });
  }
});

// POST /api/employes/:id/empreintes (Rattacher un doigt déjà existant)
router.post("/employes/:id/empreintes", async (req, res) => {
  try {
    const id = oid(req.params.id);
    const serial = text(req.body.serial, 40);
    const fingerId = Number(req.body.finger_id);

    if (!id) return res.status(400).json({ error: "identifiant invalide" });
    if (!serial) return res.status(400).json({ error: "serial requis" });
    if (!Number.isInteger(fingerId) || fingerId < 1 || fingerId > 9999)
      return res.status(400).json({ error: "finger_id invalide" });

    const resEmp = await getDB().execute({
      sql: "SELECT * FROM employes WHERE id = ?",
      args: [id],
    });
    const e = resEmp.rows[0];
    if (!e) return res.status(404).json({ error: "employé introuvable" });

    const resTerm = await getDB().execute({
      sql: "SELECT * FROM pointeuses WHERE serial = ?",
      args: [serial],
    });
    const terminal = resTerm.rows[0];
    if (!terminal) return res.status(404).json({ error: "pointeuse inconnue" });
    if (String(terminal.entreprise_id) !== String(e.entreprise_id)) {
      return res.status(409).json({
        error:
          "cette pointeuse n'est pas rattachée à l'entreprise de l'employé",
      });
    }

    const resCount = await getDB().execute({
      sql: "SELECT COUNT(*) as count FROM empreintes WHERE employe_id = ?",
      args: [id],
    });
    const nb = resCount.rows[0].count;
    if (nb >= MAX_FINGERS)
      return res
        .status(409)
        .json({ error: `maximum ${MAX_FINGERS} doigts par employé` });

    const empreinteId = generateId();
    const creeLe = new Date().toISOString();

    await getDB().execute({
      sql: `INSERT INTO empreintes (id, employe_id, entreprise_id, serial, finger_id, template_hash, est_principal, cree_le) 
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [
        empreinteId,
        id,
        e.entreprise_id,
        serial,
        fingerId,
        fingerHash(fingerId),
        nb === 0 ? 1 : 0,
        creeLe,
      ],
    });

    res.status(201).json({
      id: empreinteId,
      employe_id: id,
      entreprise_id: e.entreprise_id,
      serial,
      finger_id: fingerId,
      template_hash: fingerHash(fingerId),
      est_principal: nb === 0,
      cree_le: creeLe,
    });
  } catch (error) {
    if (
      error.message &&
      error.message.includes(
        "UNIQUE constraint failed: empreintes.serial, empreintes.template_hash",
      )
    ) {
      return res.status(409).json({
        error: "ce doigt est déjà associé à un employé sur cette pointeuse",
      });
    }
    res.status(500).json({ error: "Erreur d'écriture" });
  }
});

// DELETE /api/employes/:id/empreintes/:serial/:finger_id
router.delete(
  "/employes/:id/empreintes/:serial/:finger_id",
  async (req, res) => {
    try {
      const id = oid(req.params.id);
      const fingerId = Number(req.params.finger_id);
      if (!id || !Number.isInteger(fingerId))
        return res.status(400).json({ error: "paramètres invalides" });

      const resTarget = await getDB().execute({
        sql: "SELECT * FROM empreintes WHERE employe_id = ? AND serial = ? AND finger_id = ?",
        args: [id, req.params.serial, fingerId],
      });
      const target = resTarget.rows[0];
      if (!target)
        return res.status(404).json({ error: "empreinte introuvable" });

      await getDB().execute({
        sql: "DELETE FROM empreintes WHERE id = ?",
        args: [target.id],
      });

      if (target.est_principal === 1) {
        const resAutre = await getDB().execute({
          sql: "SELECT id FROM empreintes WHERE employe_id = ? ORDER BY cree_le ASC LIMIT 1",
          args: [id],
        });
        if (resAutre.rows[0]) {
          await getDB().execute({
            sql: "UPDATE empreintes SET est_principal = 1 WHERE id = ?",
            args: [resAutre.rows[0].id],
          });
        }
      }
      res.json({
        success: true,
        note: "association supprimée en base ; le doigt reste dans le capteur",
      });
    } catch (error) {
      res.status(500).json({ error: "Erreur de suppression" });
    }
  },
);

// ===============================================================
// ENRÔLEMENT À DISTANCE
// ===============================================================
router.post(
  "/employes/:id/enroll",
  requirePermission("gerer_employes", 2),
  requireScope(),
  requireModule("biometrie"),
  async (req, res) => {
    try {
      const employeId = oid(req.params.id);
      const serial = text(req.body.serial, 40);

      if (!employeId)
        return res.status(400).json({ error: "identifiant employé invalide" });
      if (!serial)
        return res.status(400).json({ error: "serial de la pointeuse requis" });

      const resEmp = await getDB().execute({
        sql: "SELECT * FROM employes WHERE id = ?",
        args: [employeId],
      });
      const employe = resEmp.rows[0];
      if (!employe)
        return res.status(404).json({ error: "employé introuvable" });
      if (employe.statut !== "actif")
        return res.status(409).json({ error: "employé archivé" });

      const resTerm = await getDB().execute({
        sql: "SELECT * FROM pointeuses WHERE serial = ?",
        args: [serial],
      });
      const terminal = resTerm.rows[0];
      if (!terminal)
        return res.status(404).json({ error: "pointeuse inconnue" });
      if (String(terminal.entreprise_id) !== String(employe.entreprise_id)) {
        return res.status(409).json({
          error: "cette pointeuse n'appartient pas à l'entreprise de l'employé",
        });
      }

      const resEnCours = await getDB().execute({
        sql: "SELECT * FROM enrollments WHERE employe_id = ? AND status = 'pending'",
        args: [employeId],
      });
      const enCours = resEnCours.rows[0];
      if (enCours) {
        return res.status(409).json({
          error: "un enrôlement est déjà en cours pour cet employé",
          enrollment_id: enCours.enrollment_id,
          expire_le: enCours.expire_le,
        });
      }

      const resCount = await getDB().execute({
        sql: "SELECT COUNT(*) as count FROM empreintes WHERE employe_id = ?",
        args: [employeId],
      });
      const nb = resCount.rows[0].count;
      if (nb >= MAX_FINGERS) {
        return res.status(409).json({
          error: `maximum ${MAX_FINGERS} doigts déjà enregistrés pour cet employé`,
        });
      }

      let fingerId = Number(req.body.finger_id);
      if (!Number.isInteger(fingerId) || fingerId < 1) {
        const resPris = await getDB().execute({
          sql: "SELECT finger_id FROM empreintes WHERE serial = ?",
          args: [serial],
        });
        const set = new Set(resPris.rows.map((p) => p.finger_id));
        for (let i = 1; i <= 150; i++) {
          if (!set.has(i)) {
            fingerId = i;
            break;
          }
        }
        if (!fingerId)
          return res.status(409).json({ error: "capteur plein (150 doigts)" });
      }

      const enrollmentId = crypto.randomUUID();
      const expireLe = new Date(Date.now() + ENROLL_TTL_MS).toISOString();
      const creeLe = new Date().toISOString();
      const nomComplet = [employe.prenom, employe.nom]
        .filter(Boolean)
        .join(" ");

      await getDB().execute({
        sql: `INSERT INTO enrollments (id, enrollment_id, employe_id, entreprise_id, serial, finger_id, status, nom, cree_le, expire_le) 
            VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?)`,
        args: [
          generateId(),
          enrollmentId,
          employeId,
          employe.entreprise_id,
          serial,
          fingerId,
          nomComplet,
          creeLe,
          expireLe,
        ],
      });

      const cmd = {
        command: "0x100200",
        device_id: terminal.serial,
        device_type: "biometric",
        enrollment_id: enrollmentId,
        employee_id: String(employeId),
        finger_id: fingerId,
        employee_name: nomComplet,
        timestamp: new Date().toISOString(),
      };

      const publie = mqttClient.respond(serial, cmd);

      if (!publie) {
        await getDB().execute({
          sql: "UPDATE enrollments SET status = 'failed', error = 'MQTT non connecté' WHERE enrollment_id = ?",
          args: [enrollmentId],
        });
        return res
          .status(503)
          .json({ error: "MQTT non connecté, réessayez dans 10 secondes" });
      }

      res.status(202).json({
        success: true,
        message: "Enrôlement envoyé à la pointeuse. Posez le doigt.",
        enrollment_id: enrollmentId,
        serial,
        finger_id: fingerId,
        expire_le: expireLe,
      });
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: "Erreur d'enrôlement" });
    }
  },
);

// POST /api/employes/:id/horaire
router.post(
  "/employes/:id/horaire",
  requirePermission("gerer_employes"),
  async (req, res) => {
    try {
      const employeId = oid(req.params.id);
      const horaireId = oid(req.body.horaire_id);

      if (!employeId)
        return res.status(400).json({ error: "identifiant employé invalide" });
      if (!horaireId)
        return res.status(400).json({ error: "horaire_id invalide" });

      // Vérifier que l'employé existe
      const resEmp = await getDB().execute({
        sql: "SELECT id FROM employes WHERE id = ?",
        args: [employeId],
      });
      if (!resEmp.rows[0])
        return res.status(404).json({ error: "employé introuvable" });

      // Vérifier que l'horaire existe
      const resHor = await getDB().execute({
        sql: "SELECT id FROM horaires WHERE id = ?",
        args: [horaireId],
      });
      if (!resHor.rows[0])
        return res.status(404).json({ error: "horaire introuvable" });

      // Désactiver l'ancien horaire (si existe)
      await getDB().execute({
        sql: "UPDATE employes_horaires SET date_fin = ? WHERE employe_id = ? AND date_fin IS NULL",
        args: [new Date().toISOString(), employeId],
      });

      // Assigner le nouveau
      await getDB().execute({
        sql: "INSERT INTO employes_horaires (employe_id, horaire_id, date_debut) VALUES (?, ?, ?)",
        args: [employeId, horaireId, new Date().toISOString()],
      });

      res.json({ success: true, message: "Horaire assigné avec succès" });
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: "Erreur d'assignation de l'horaire" });
    }
  },
);

module.exports = router;
