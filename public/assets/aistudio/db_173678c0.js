// ---------------------------------------------------------------
// db.js : connexion Turso (SQL) et création des tables
// ---------------------------------------------------------------
const { createClient } = require("@libsql/client");
const config = require("./config");
const crypto = require("crypto");

let db = null;

async function connectDB() {
  let usingMemoryFallback = false;
  try {
    if (config.TURSO_DATABASE_URL) {
      db = createClient({
        url: config.TURSO_DATABASE_URL,
        authToken: config.TURSO_AUTH_TOKEN,
      });
      await db.execute("SELECT 1");
    } else {
      usingMemoryFallback = true;
      console.warn("⚠️ TURSO_DATABASE_URL non défini — utilisation de la base SQLite en mémoire (données temporaires)");
      db = createClient({ url: "file::memory:" });
    }
  } catch (connErr) {
    usingMemoryFallback = true;
    console.warn("⚠️ Connexion Turso impossible (" + connErr.message + ") — bascule sur SQLite en mémoire");
    db = createClient({ url: "file::memory:" });
  }

  try {

    // 1. Création des tables
    await db.batch([
      `CREATE TABLE IF NOT EXISTS entreprises (
        id TEXT PRIMARY KEY, nom TEXT NOT NULL, adresse TEXT, contact TEXT, telephone TEXT, fuseau TEXT, statut TEXT DEFAULT 'actif', cree_le TEXT, modifie_le TEXT, archive_le TEXT
      )`,
      `CREATE TABLE IF NOT EXISTS sites (
        id TEXT PRIMARY KEY, entreprise_id TEXT NOT NULL, nom TEXT NOT NULL, adresse TEXT, latitude REAL, longitude REAL, rayon_metres INTEGER DEFAULT 100, statut TEXT DEFAULT 'actif', cree_le TEXT, archive_le TEXT
      )`,
      `CREATE TABLE IF NOT EXISTS departements (
        id TEXT PRIMARY KEY, site_id TEXT NOT NULL, entreprise_id TEXT NOT NULL, nom TEXT NOT NULL, statut TEXT DEFAULT 'actif', date_creation TEXT
      )`,
      `CREATE TABLE IF NOT EXISTS pointeuses (
        id TEXT PRIMARY KEY, serial TEXT UNIQUE NOT NULL, nom TEXT, departement_id TEXT, entreprise_id TEXT, site_id TEXT, bios_pairing_code TEXT, bios_statut TEXT DEFAULT 'Inactif', bios_date_generation TEXT, statut TEXT DEFAULT 'actif', cree_le TEXT, last_seen TEXT, version TEXT, online_since TEXT, templates INTEGER, rssi INTEGER, offline_pending INTEGER
      )`,
      `CREATE TABLE IF NOT EXISTS employes (
        id TEXT PRIMARY KEY, entreprise_id TEXT NOT NULL, site_id TEXT, nom TEXT NOT NULL, prenom TEXT, matricule TEXT, poste TEXT, statut TEXT DEFAULT 'actif', cree_le TEXT, modifie_le TEXT, archive_le TEXT
      )`,
      `CREATE TABLE IF NOT EXISTS empreintes (
        id TEXT PRIMARY KEY, employe_id TEXT NOT NULL, entreprise_id TEXT NOT NULL, serial TEXT NOT NULL, finger_id INTEGER NOT NULL, template_hash TEXT NOT NULL, est_principal INTEGER DEFAULT 0, cree_le TEXT
      )`,
      `CREATE TABLE IF NOT EXISTS pointages (
        id TEXT PRIMARY KEY, template_hash TEXT, nom TEXT, serial_pointeuse TEXT NOT NULL, 
        date TEXT NOT NULL, resultat TEXT NOT NULL, offline INTEGER DEFAULT 0, 
        time_approx INTEGER DEFAULT 0, time_unknown INTEGER DEFAULT 0, recu_le TEXT, 
        entreprise_id TEXT, site_id TEXT, employe_id TEXT, event_id TEXT, 
        type_pointage TEXT DEFAULT 'entree',
        statut_presence TEXT DEFAULT 'normal'
      )`,
      `CREATE TABLE IF NOT EXISTS enrollments (
        id TEXT PRIMARY KEY, enrollment_id TEXT UNIQUE NOT NULL, employe_id TEXT, entreprise_id TEXT, serial TEXT, finger_id INTEGER, status TEXT DEFAULT 'pending', nom TEXT, cree_le TEXT, expire_le TEXT, termine_le TEXT, error TEXT, template_hash TEXT
      )`,
      `CREATE TABLE IF NOT EXISTS utilisateurs (
        id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, password_hash TEXT NOT NULL, role TEXT NOT NULL, entreprise_id TEXT, cree_le TEXT, reset_code TEXT, reset_expires TEXT
      )`,
      `CREATE TABLE IF NOT EXISTS role_permissions (
        role TEXT NOT NULL, permission TEXT NOT NULL, actif INTEGER DEFAULT 0, PRIMARY KEY (role, permission)
      )`,
      `CREATE TABLE IF NOT EXISTS utilisateur_permissions (
        utilisateur_id TEXT NOT NULL, permission TEXT NOT NULL, actif INTEGER NOT NULL, modifie_par TEXT, modifie_le TEXT, PRIMARY KEY (utilisateur_id, permission)
      )`,
      `CREATE TABLE IF NOT EXISTS horaires (
        id TEXT PRIMARY KEY, entreprise_id TEXT NOT NULL, nom TEXT NOT NULL, 
        heure_debut TEXT NOT NULL, heure_fin TEXT NOT NULL, pause_debut TEXT, pause_fin TEXT, 
        jours_semaine TEXT NOT NULL, tolerance_retard_min INTEGER DEFAULT 15, 
        statut TEXT DEFAULT 'actif', cree_le TEXT
      )`,
      `CREATE TABLE IF NOT EXISTS employes_horaires (
        id TEXT PRIMARY KEY, employe_id TEXT NOT NULL, horaire_id TEXT NOT NULL, date_debut TEXT NOT NULL, date_fin TEXT
      )`,
      `CREATE TABLE IF NOT EXISTS jours_feries (
        id TEXT PRIMARY KEY, entreprise_id TEXT NOT NULL, site_id TEXT, date TEXT NOT NULL, 
        nom TEXT NOT NULL, recurrent INTEGER DEFAULT 0, cree_le TEXT
      )`,
      `CREATE TABLE IF NOT EXISTS presences_jour (
        id TEXT PRIMARY KEY, employe_id TEXT NOT NULL, entreprise_id TEXT NOT NULL, site_id TEXT,
        date TEXT NOT NULL, statut TEXT NOT NULL, premiere_entree TEXT, derniere_sortie TEXT,
        temps_travaille_min INTEGER DEFAULT 0, retard_min INTEGER DEFAULT 0,
        est_justifie INTEGER DEFAULT 0, motif_justification TEXT, justifie_par TEXT, justifie_le TEXT,
        calcule_le TEXT,
        UNIQUE(employe_id, date)
      )`,
      // NOUVEAU : Catalogue des modules
      `CREATE TABLE IF NOT EXISTS modules (
        id TEXT PRIMARY KEY, code TEXT UNIQUE NOT NULL, nom TEXT NOT NULL, description TEXT, actif INTEGER DEFAULT 1, cree_le TEXT
      )`,
      // NOUVEAU : Modules activés par entreprise
      `CREATE TABLE IF NOT EXISTS entreprise_modules (
        entreprise_id TEXT NOT NULL, module_code TEXT NOT NULL, date_activation TEXT NOT NULL, date_desactivation TEXT, active_par TEXT, PRIMARY KEY (entreprise_id, module_code)
      )`,
      // NOUVEAU : Phase 2 logs et sessions
      `CREATE TABLE IF NOT EXISTS logs_activite (
        id TEXT PRIMARY KEY, utilisateur_id TEXT, entreprise_id TEXT, action TEXT NOT NULL, details TEXT, ip TEXT, cree_le TEXT
      )`,
      `CREATE TABLE IF NOT EXISTS sessions (
        id TEXT PRIMARY KEY, utilisateur_id TEXT NOT NULL, token_hash TEXT NOT NULL, device_info TEXT, expire_le TEXT NOT NULL, cree_le TEXT
      )`,
      // Portée : sites autorisés pour un utilisateur (portee = 'sites')
      `CREATE TABLE IF NOT EXISTS utilisateur_sites (
        utilisateur_id TEXT NOT NULL, site_id TEXT NOT NULL, PRIMARY KEY (utilisateur_id, site_id)
      )`,
      // Portée : entreprises confiées à un technicien
      `CREATE TABLE IF NOT EXISTS utilisateur_entreprises (
        utilisateur_id TEXT NOT NULL, entreprise_id TEXT NOT NULL, PRIMARY KEY (utilisateur_id, entreprise_id)
      )`,
    ]);

    // 1b. Migration de employes_horaires si l'ancienne table avait employe_id comme clé primaire sans colonne id
    try {
      const pragmaEH = await db.execute("PRAGMA table_info(employes_horaires)");
      const hasIdCol = pragmaEH.rows.some((c) => c.name === "id");
      if (!hasIdCol) {
        const existingRows = await db.execute("SELECT employe_id, horaire_id, date_debut, date_fin FROM employes_horaires");
        await db.execute(`CREATE TABLE employes_horaires_new (
          id TEXT PRIMARY KEY, employe_id TEXT NOT NULL, horaire_id TEXT NOT NULL, date_debut TEXT NOT NULL, date_fin TEXT
        )`);
        for (const r of existingRows.rows) {
          await db.execute({
            sql: "INSERT INTO employes_horaires_new (id, employe_id, horaire_id, date_debut, date_fin) VALUES (?, ?, ?, ?, ?)",
            args: [generateId(), r.employe_id, r.horaire_id, r.date_debut, r.date_fin || null],
          });
        }
        await db.execute("DROP TABLE employes_horaires");
        await db.execute("ALTER TABLE employes_horaires_new RENAME TO employes_horaires");
        console.log("✅ Table employes_horaires migrée avec historique");
      }
    } catch (err) {
      console.warn("⚠️ Vérification migration employes_horaires :", err.message);
    }

    // 2. Ajout des colonnes manquantes
    const columnsToAdd = [
      { table: "employes", column: "email", type: "TEXT" },
      { table: "employes", column: "telephone", type: "TEXT" },
      { table: "employes", column: "date_embauche", type: "TEXT" },
      { table: "employes", column: "type_contrat", type: "TEXT" },
      { table: "entreprises", column: "logo_url", type: "TEXT" },
      { table: "entreprises", column: "devise", type: "TEXT DEFAULT 'FCFA'" },
      {
        table: "entreprises",
        column: "max_fingers_per_employe",
        type: "INTEGER DEFAULT 5",
      },
      { table: "sites", column: "ville", type: "TEXT" },
      { table: "sites", column: "pays", type: "TEXT DEFAULT 'Burkina Faso'" },
      { table: "sites", column: "modifie_le", type: "TEXT" },
      { table: "departements", column: "modifie_le", type: "TEXT" },
      { table: "departements", column: "archive_le", type: "TEXT" },
      { table: "jours_feries", column: "site_id", type: "TEXT" },
      { table: "pointeuses", column: "mode", type: "TEXT DEFAULT 'normal'" },
      {
        table: "pointages",
        column: "methode",
        type: "TEXT DEFAULT 'biometrie'",
      },
      {
        table: "horaires",
        column: "tolerance_depart_min",
        type: "INTEGER DEFAULT 15",
      },
      // Portée et statut des utilisateurs
      {
        table: "utilisateurs",
        column: "portee",
        type: "TEXT DEFAULT 'entreprise'",
      },
      {
        table: "utilisateurs",
        column: "statut",
        type: "TEXT DEFAULT 'actif'",
      },
    ];

    for (const { table, column, type } of columnsToAdd) {
      try {
        await db.execute(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
        console.log(`✅ Colonne ${column} ajoutée à ${table}`);
      } catch (err) {
        if (!err.message.includes("duplicate column name")) {
          console.error(
            `❌ Erreur ajout colonne ${column} à ${table}:`,
            err.message,
          );
        }
      }
    }

    // 3. Création des index
    await db.batch([
      `CREATE INDEX IF NOT EXISTS idx_pointeuses_serial ON pointeuses(serial)`,
      `CREATE INDEX IF NOT EXISTS idx_employes_entreprise ON employes(entreprise_id)`,
      `CREATE INDEX IF NOT EXISTS idx_empreintes_serial_hash ON empreintes(serial, template_hash)`,
      `CREATE INDEX IF NOT EXISTS idx_pointages_serial_date ON pointages(serial_pointeuse, date)`,
      `CREATE INDEX IF NOT EXISTS idx_enrollments_id ON enrollments(enrollment_id)`,
      `CREATE INDEX IF NOT EXISTS idx_pointages_employe_date ON pointages(employe_id, date)`,
      `CREATE INDEX IF NOT EXISTS idx_pointages_entreprise_date ON pointages(entreprise_id, date)`,
      `CREATE INDEX IF NOT EXISTS idx_employes_nom ON employes(nom)`,
      `CREATE INDEX IF NOT EXISTS idx_sites_entreprise ON sites(entreprise_id)`,
      `CREATE INDEX IF NOT EXISTS idx_departements_entreprise ON departements(entreprise_id)`,
      `CREATE INDEX IF NOT EXISTS idx_jours_feries_entreprise_date ON jours_feries(entreprise_id, date)`,
      `CREATE INDEX IF NOT EXISTS idx_employes_horaires_emp ON employes_horaires(employe_id, date_fin)`,
      `CREATE INDEX IF NOT EXISTS idx_presences_jour_ent_date ON presences_jour(entreprise_id, date)`,
      `CREATE INDEX IF NOT EXISTS idx_presences_jour_emp_date ON presences_jour(employe_id, date)`,
      `CREATE INDEX IF NOT EXISTS idx_sessions_utilisateur ON sessions(utilisateur_id)`,
      `CREATE INDEX IF NOT EXISTS idx_sessions_token_hash ON sessions(token_hash)`,
      `CREATE INDEX IF NOT EXISTS idx_logs_utilisateur ON logs_activite(utilisateur_id)`,
      `CREATE INDEX IF NOT EXISTS idx_logs_date ON logs_activite(cree_le)`,
      `CREATE INDEX IF NOT EXISTS idx_utilisateur_permissions_user ON utilisateur_permissions(utilisateur_id)`,
      `CREATE INDEX IF NOT EXISTS idx_entreprise_modules_entreprise ON entreprise_modules(entreprise_id)`,
    ]);

    // 3b. Index UNIQUES (anti-doublons)
    const uniqueIndexes = [
      `CREATE UNIQUE INDEX IF NOT EXISTS idx_pointages_event_id ON pointages(event_id) WHERE event_id IS NOT NULL`,
      `CREATE UNIQUE INDEX IF NOT EXISTS idx_empreintes_serial_hash_u ON empreintes(serial, template_hash)`,
      `CREATE UNIQUE INDEX IF NOT EXISTS idx_employes_entreprise_matricule ON employes(entreprise_id, matricule) WHERE matricule IS NOT NULL`,
      `CREATE UNIQUE INDEX IF NOT EXISTS idx_jours_feries_ent_global ON jours_feries(entreprise_id, date) WHERE site_id IS NULL`,
      `CREATE UNIQUE INDEX IF NOT EXISTS idx_jours_feries_ent_site ON jours_feries(entreprise_id, site_id, date) WHERE site_id IS NOT NULL`,
    ];
    for (const sql of uniqueIndexes) {
      try {
        await db.execute(sql);
      } catch (err) {
        console.warn(
          "⚠️ Index unique non créé (doublons existants ?) :",
          err.message,
        );
      }
    }

    // 4. Insertion des modules (catalogue)
    const checkModules = await db.execute(
      "SELECT COUNT(*) as count FROM modules",
    );
    if (checkModules.rows[0].count === 0) {
      await db.batch([
        `INSERT INTO modules (id, code, nom, description) VALUES 
        ('mod-bio', 'biometrie', 'Biométrie', 'Pointage par empreinte digitale'),
        ('mod-rfid', 'rfid', 'RFID', 'Pointage par carte RFID'),
        ('mod-qr', 'qrcode', 'QR Code', 'Pointage par QR Code via mobile')`,
      ]);
      console.log("✅ Catalogue des modules inséré");
    }

    // 5. Insertion des permissions par défaut
    const checkPerms = await db.execute(
      "SELECT COUNT(*) as count FROM role_permissions",
    );
    if (checkPerms.rows[0].count === 0) {
      await db.batch([
        `INSERT INTO role_permissions (role, permission, actif) VALUES 
        ('superadmin', 'gerer_entreprises', 2), ('superadmin', 'gerer_sites', 2), ('superadmin', 'gerer_departements', 2), ('superadmin', 'gerer_employes', 2), ('superadmin', 'gerer_pointeuses', 2), ('superadmin', 'gerer_utilisateurs', 2), ('superadmin', 'voir_pointages', 2),
        ('admin', 'gerer_employes', 2), ('admin', 'voir_pointages', 1),
        ('rh', 'gerer_employes', 2), ('rh', 'voir_pointages', 1),
        ('technicien', 'gerer_pointeuses', 2), ('technicien', 'voir_pointages', 1),
        ('employe', 'voir_pointages', 1)`,
      ]);
      console.log("✅ Permissions par défaut insérées");
    }

    // 5b. Nouveaux droits : INSERT OR IGNORE, relancé à chaque démarrage sans risque.
    // Les droits absents valent 0. Un droit déjà modifié n'est jamais écrasé.
    await db.execute(`INSERT OR IGNORE INTO role_permissions (role, permission, actif) VALUES
      ('superadmin', 'gerer_horaires', 2), ('superadmin', 'gerer_jours_feries', 2),
      ('superadmin', 'voir_pointeuses', 2), ('superadmin', 'generer_bios', 2),
      ('superadmin', 'creer_entreprise', 2), ('superadmin', 'gerer_modules', 2),
      ('superadmin', 'creer_comptes', 2),
      ('superadmin', 'voir_presences', 2), ('superadmin', 'gerer_presences', 2),
      ('admin', 'gerer_horaires', 2), ('admin', 'gerer_jours_feries', 2), ('admin', 'voir_pointeuses', 1),
      ('admin', 'gerer_sites', 2), ('admin', 'gerer_departements', 2), ('admin', 'gerer_entreprises', 1),
      ('admin', 'voir_presences', 1), ('admin', 'gerer_presences', 2),
      ('rh', 'gerer_horaires', 1), ('rh', 'gerer_jours_feries', 1),
      ('rh', 'voir_presences', 1), ('rh', 'gerer_presences', 2),
      ('technicien', 'voir_pointeuses', 1), ('technicien', 'gerer_entreprises', 1),
      ('employe', 'voir_presences', 1)`);

    // 6. Création des vues
    try {
      await db.execute(`
        CREATE VIEW IF NOT EXISTS vue_pointages_journaliers AS
        SELECT p.date, p.employe_id, e.nom || ' ' || COALESCE(e.prenom, '') AS nom_complet, p.type_pointage, p.statut_presence, p.entreprise_id, p.site_id
        FROM pointages p LEFT JOIN employes e ON p.employe_id = e.id WHERE p.resultat = 'accepte'
      `);
    } catch (e) {
      console.log("Vue pointages_journaliers existe déjà");
    }

    try {
      await db.execute(`
        CREATE VIEW IF NOT EXISTS vue_retards_du_jour AS
        SELECT e.nom || ' ' || COALESCE(e.prenom, '') AS nom_complet, p.date, p.type_pointage, p.statut_presence
        FROM pointages p JOIN employes e ON p.employe_id = e.id WHERE p.statut_presence = 'retard'
      `);
    } catch (e) {
      console.log("Vue retards_du_jour existe déjà");
    }

    console.log("✅ Toutes les tables, modules, vues et index sont prêts");
    console.log(
      usingMemoryFallback
        ? "💾 Base de données SQLite en mémoire prête (mode local)"
        : "💾 Connecté à la base de données Turso (SQL)"
    );
  } catch (error) {
    console.error("❌ Erreur d'initialisation de la base de données :", error);
    process.exit(1);
  }
}

function getDB() {
  if (!db) throw new Error("Base de données non initialisée");
  return db;
}

function generateId() {
  return crypto.randomUUID();
}

function isReady() {
  return !!db;
}

module.exports = { connectDB, getDB, isReady, generateId };
