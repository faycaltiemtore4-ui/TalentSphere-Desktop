// handlers.js
const { getDB, generateId } = require("./db");
const { respond } = require("./mqtt");
const { CMD } = require("./config");
const { fullName, fingerIdOf, isValidBiosSerial } = require("./utils");
const { getLocalDateParts, recalculerPresenceJour } = require("./services/presences");

async function handleScan(serial, data) {
  const resTerminal = await getDB().execute({
    sql: "SELECT * FROM pointeuses WHERE serial = ?",
    args: [serial],
  });
  const terminal = resTerminal.rows[0];

  if (!terminal) {
    console.warn(`⛔ [${serial}] Scan refusé : pointeuse inconnue`);
    respond(serial, { command: CMD.REFUSED, reason: "device_unknown" });
    return;
  }

  let date = new Date().toISOString();
  const hasTs = Number(data.ts) > 0;
  if (hasTs) date = new Date(Number(data.ts) * 1000).toISOString();

  const resEmpreinte = await getDB().execute({
    sql: "SELECT * FROM empreintes WHERE serial = ? AND template_hash = ?",
    args: [serial, data.template_hash],
  });
  const empreinte = resEmpreinte.rows[0];

  let employe = null;
  if (empreinte) {
    const resEmploye = await getDB().execute({
      sql: "SELECT * FROM employes WHERE id = ?",
      args: [empreinte.employe_id],
    });
    employe = resEmploye.rows[0];
  }

  let resultat, nom;
  if (employe && employe.statut !== "archive") {
    resultat = "accepte";
    nom = fullName(employe);
  } else if (employe) {
    resultat = "refuse";
    nom = fullName(employe);
  } else {
    resultat = "inconnu";
    nom = null;
  }

  let fuseau = "Africa/Ouagadougou";
  const entIdForTz = (employe && employe.entreprise_id) || terminal.entreprise_id;
  if (entIdForTz) {
    const resEnt = await getDB().execute({
      sql: "SELECT fuseau FROM entreprises WHERE id = ?",
      args: [entIdForTz],
    });
    if (resEnt.rows[0]?.fuseau) fuseau = resEnt.rows[0].fuseau;
  }

  const localParts = getLocalDateParts(date, fuseau);

  // --- LOGIQUE ENTREE / SORTIE ---
  let typePointage = "entree";
  if (resultat === "accepte" && employe) {
    const resDernier = await getDB().execute({
      sql: `SELECT type_pointage, date FROM pointages WHERE employe_id = ? AND resultat = 'accepte' ORDER BY date DESC LIMIT 5`,
      args: [employe.id],
    });
    const dernierDuJour = resDernier.rows.find(
      (p) => getLocalDateParts(p.date, fuseau).dateStr === localParts.dateStr,
    );
    if (dernierDuJour) {
      typePointage = dernierDuJour.type_pointage === "entree" ? "sortie" : "entree";
    }
  }

  const isOffline = data.offline ? 1 : 0;
  const isTimeApprox = data.time_approx ? 1 : 0;
  const isTimeUnknown = data.time_unknown || (data.offline && !hasTs) ? 1 : 0;

  // --- LOGIQUE DE RETARD ---
  let statutPresence = "normal";
  if (resultat === "accepte" && employe && typePointage === "entree" && !isTimeUnknown) {
    const resHoraire = await getDB().execute({
      sql: `SELECT h.* FROM horaires h 
            JOIN employes_horaires eh ON h.id = eh.horaire_id 
            WHERE eh.employe_id = ? AND eh.date_fin IS NULL
            ORDER BY eh.date_debut DESC LIMIT 1`,
      args: [employe.id],
    });
    const horaire = resHoraire.rows[0];

    if (horaire) {
      const joursActifs = horaire.jours_semaine.split(",").map(Number);

      if (joursActifs.includes(localParts.dayOfWeek)) {
        const [hDeb, mDeb] = horaire.heure_debut.split(":").map(Number);
        const heureDebutPrevue = hDeb * 60 + mDeb;

        const retardMinutes = localParts.minutes - heureDebutPrevue;
        if (retardMinutes > horaire.tolerance_retard_min) {
          statutPresence = "retard";
          console.log(
            `⏰ [${serial}] Retard de ${retardMinutes} min pour ${nom}`,
          );
        }
      }
    }
  }

  const pointageId = generateId();
  const recuLe = new Date().toISOString();

  const entrepriseId =
    (employe && employe.entreprise_id) || terminal.entreprise_id || null;
  const siteId = terminal.site_id || (employe && employe.site_id) || null;
  const employeId = employe ? employe.id : null;
  const eventId = typeof data.event_id === "string" ? data.event_id : null;

  try {
    await getDB().execute({
      sql: `INSERT INTO pointages (
        id, template_hash, nom, serial_pointeuse, date, resultat, 
        offline, time_approx, time_unknown, recu_le, entreprise_id, site_id, 
        employe_id, event_id, type_pointage, statut_presence
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [
        pointageId,
        data.template_hash,
        nom,
        serial,
        date,
        resultat,
        isOffline,
        isTimeApprox,
        isTimeUnknown,
        recuLe,
        entrepriseId,
        siteId,
        employeId,
        eventId,
        typePointage,
        statutPresence,
      ],
    });

    const label = nom || data.template_hash;
    const labelType = typePointage === "entree" ? "Entrée" : "Sortie";
    if (resultat === "accepte") {
      console.log(`✅ [${serial}] ${labelType} : ${label}`);
      if (employe) {
        recalculerPresenceJour({
          employeId: employe.id,
          dateStr: localParts.dateStr,
        }).catch((e) => console.error("Erreur recalcul présence:", e.message));
      }
    } else if (resultat === "refuse") {
      console.log(`⛔ [${serial}] Employé archivé : ${label}`);
    } else {
      console.log(`❌ [${serial}] Inconnu : ${data.template_hash}`);
    }
  } catch (err) {
    if (
      err.message &&
      err.message.includes("UNIQUE constraint failed: pointages.event_id")
    ) {
      console.log(`↩️  [${serial}] Doublon ignoré : ${eventId}`);
    } else {
      console.error("Erreur insertion pointage:", err);
    }
  }

  if (resultat === "accepte") {
    respond(serial, { command: CMD.ACCEPTED, name: nom, type: typePointage });
  } else {
    respond(serial, { command: CMD.REFUSED, reason: resultat });
  }
}

async function handleEnrollmentResult(serial, data) {
  const resEnr = await getDB().execute({
    sql: "SELECT * FROM enrollments WHERE enrollment_id = ?",
    args: [data.enrollment_id],
  });
  const enr = resEnr.rows[0];
  if (!enr || enr.status === "done") return;

  if (data.success && data.template_hash) {
    const fingerId =
      Number.isInteger(Number(data.finger_id)) && Number(data.finger_id) > 0
        ? Number(data.finger_id)
        : fingerIdOf(data.template_hash);
    const resCount = await getDB().execute({
      sql: "SELECT COUNT(*) as count FROM empreintes WHERE employe_id = ?",
      args: [enr.employe_id],
    });
    const dejaLa = resCount.rows[0].count;

    try {
      await getDB().execute({
        sql: `INSERT INTO empreintes (id, employe_id, entreprise_id, serial, finger_id, template_hash, est_principal, cree_le) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [
          generateId(),
          enr.employe_id,
          enr.entreprise_id,
          serial,
          fingerId,
          data.template_hash,
          dejaLa === 0 ? 1 : 0,
          new Date().toISOString(),
        ],
      });
      await getDB().execute({
        sql: "UPDATE enrollments SET status = 'done', template_hash = ?, termine_le = ? WHERE enrollment_id = ?",
        args: [data.template_hash, new Date().toISOString(), enr.enrollment_id],
      });
      console.log(
        `🆕 [${serial}] Doigt enrôlé : ${enr.nom} -> ${data.template_hash}`,
      );
    } catch (err) {
      if (
        err.message &&
        err.message.includes(
          "UNIQUE constraint failed: empreintes.serial, empreintes.template_hash",
        )
      ) {
        await getDB().execute({
          sql: "UPDATE enrollments SET status = 'failed', error = 'slot déjà associé' WHERE enrollment_id = ?",
          args: [enr.enrollment_id],
        });
      } else throw err;
    }
  } else {
    await getDB().execute({
      sql: "UPDATE enrollments SET status = 'failed', error = ?, termine_le = ? WHERE enrollment_id = ?",
      args: [
        data.error || "inconnue",
        new Date().toISOString(),
        enr.enrollment_id,
      ],
    });
  }
}

async function handleDeviceInfo(serial, data) {
  const setClauses = ["last_seen = ?"];
  const args = [new Date().toISOString()];

  if (data.version) {
    setClauses.push("version = ?");
    args.push(data.version);
  }
  if (data.status === "online") {
    setClauses.push("online_since = ?");
    args.push(new Date().toISOString());
    setClauses.push("bios_statut = 'Actif'");
  }
  if (data.action === "status") {
    if (data.templates !== undefined) {
      setClauses.push("templates = ?");
      args.push(data.templates);
    }
    if (data.rssi !== undefined) {
      setClauses.push("rssi = ?");
      args.push(data.rssi);
    }
    if (data.offline_pending !== undefined) {
      setClauses.push("offline_pending = ?");
      args.push(data.offline_pending);
    }
  }
  args.push(serial);

  try {
    await getDB().execute({
      sql: `UPDATE pointeuses SET ${setClauses.join(", ")} WHERE serial = ?`,
      args,
    });
  } catch (err) {
    console.error("Erreur update pointeuse:", err);
  }
}

async function routeMessage(topic, message) {
  try {
    const data = JSON.parse(message.toString());
    const serial = String(topic).split("/")[3];
    if (!isValidBiosSerial(serial)) {
      console.warn(`⛔ Serial MQTT non conforme ignoré : "${serial}"`);
      return;
    }
    if (data.action === "enrollment_result")
      return await handleEnrollmentResult(serial, data);
    if (data.action || data.event || data.status)
      return await handleDeviceInfo(serial, data);
    if (data.template_hash) return await handleScan(serial, data);
  } catch (error) {
    console.error("Erreur traitement message :", error);
  }
}

module.exports = { routeMessage };
