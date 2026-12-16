# AUDIT COMPLÉMENTAIRE — CLIENT MOBILE (TalentSphere-Mobile)

> Mission complémentaire de `AUDIT_REPORT.md` (constats F01→F78, **non répétés ici** — renvois F..).
> Lecture seule. Constats numérotés **C01→** (séquence partagée avec `AUDIT_CLIENT_desktop.md`).
> Date : 2026-12-15 · Statuts : CONFIRMÉ / PROBABLE / À VÉRIFIER.

## 0. Périmètre — fichiers lus et tailles (lignes)

| Fichier (src/) | Lignes | Lecture |
|---|---|---|
| features/rapports/screens/RapportsScreen.js | 1931 | ✅ lu intégralement |
| features/utilisateurs/screens/UtilisateursScreen.js | 1670 | à faire |
| features/pointeuses/screens/PointeusesScreen.js | 1048 | à faire |
| features/pointages/screens/PointagesScreen.js | 873 | à faire |
| features/employes/screens/EmployesScreen.js | 4238 | partiel (~10 % : l.575-600,1270-1340,2400-2580) → compléter |
| features/modules/screens/QrCodeModuleScreen.js | 1620 | partiel (~30 % : l.360-560,740-840) → compléter |
| features/modules/screens/RfidModuleScreen.js | 1089 | à faire |
| features/modules/screens/ModulesScreen.js | 321 | à faire |
| features/auth/screens/LoginScreen.js | 259 | à faire |
| features/dashboard/screens/DashboardScreen.js | 473 | à faire |
| features/dashboard/screens/SuperAdminDashboardScreen.js | 86 | à faire |
| features/dashboard/screens/AdminDashboardScreen.js | **0 (vide)** | à vérifier (imports ?) |
| features/dashboard/api.js | **0 (vide)** | à vérifier (imports ?) |
| features/dashboard/components/ServerStatus.js | **0 (vide)** | à vérifier (imports ?) |
| features/employes/api.js · pointeuses/api.js | 128 · 93 | à faire |
| features/organisation/screens/SitesDeptsScreen.js | 702 | à faire |
| features/admin/screens/EquipementsScreen.js | 778 | à faire |
| utils/exportReports.js | 206 | à faire |
| utils/spreadsheetImport.js | 236 | à faire |
| utils/qrMatrix.js | 336 | à faire |
| utils/employeeAccount.js · terminalUtils.js | 197 · 33 | à faire |
| utils/complianceStore.js | 604 | ✅ lu (F58/F62) |
| components/QrCameraScannerModal.js | 556 | à faire |
| components/ui/SignaturePad.js | 328 | à faire |
| components/LiveActivityMonitor.js | 478 | à faire |
| components/Can.js | 10 | à faire |
| context/ScopeContext.js · NotificationContext.js | 116 · 258 | à faire |
| hooks/usePermission·useModule·useScope·useAuth·usePWAInstall | 10·10·29·8·78 | à faire |
| bootstrap/AppProviders.js · RootNavigator.js | 76 · 68 | à faire |
| navigation/AppNavigator.js | 751 | à faire |
| services/api.js · http/errors.js | 26 · 25 | à faire |
| Déjà lus (rapport F) : AuthContext.js, secureStore.js, http/client.js, deviceGeo.js, payrollCalc.js, payrollStore.js, registry.js, config/*, app.json, eas.json | — | ✅ |

## 1. Résumé (scores /10 — client mobile)

| Domaine | Score | Commentaire |
|---|---|---|
| Écrans & contrôle d'accès UI | 6/10 | Gates `usePermission`/`canWrite*`/`isSuperAdmin` globalement présents et alignés serveur ; trous : boutons sans gate (C16), règles de paie sans permission (C03), rôles superadmin proposés à tort (C11) |
| Exports | 4/10 | **Injection formule CSV (C23)** ; xlsx 0.18.5 HIGH npm audit (C24) ; PDF/expo-print sûr (escapeHtml) mais QR maison ECC-L tronquant à 134 o (C41) ; totaux paie impactés par troncatures 100/500 (C01/C18/C21) |
| Stockage/jetons/déconnexion | 2/10 | JWT SecureStore ✅ mais **credentials employees en clair AsyncStorage + annuaire + PDF « confidentiel » (C09/C22)** ; logout ne purge que 3 clés (paie, tâches, consentements, PV, file offline QR, dernière connexion : survivent) |
| Composants sensibles | 6/10 | Scanner QR solide ✅, SignaturePad sans injection ✅ (svgMarkup réinjecté brut = FAIBLE C35), QR maison fragile (C41), liaison d'appareil morte (C30) |
| Robustesse/erreurs | 5/10 | Errors normalisées + retry client ✅, slowWake ✅, bloquages offline enrôlement ✅ ; mais polling 10 s sans backoff (C45), 404 silencieuses sur routes mortes (C19/C30), champs dates non validés (C06/C27) |
| Dépendances | 4/10 | **npm audit : 1 high (xlsx, no fix) + 3 moderate (minimatch via expo)** ; xlsx abandonné npm (C24) ; pas de doublon majeur ; `services/api.js` client parallèle mort (C36) |
| Textes/a11y | 3/10 | 0 i18n (FR en dur), 6 labels a11y sur toute l'app (C43) |

## 2. Tableau des constats C (mobile)

| ID | Gravité | Statut | Fichier:lignes | Description | Impact | Correctif | Effort |
|---|---|---|---|---|---|---|---|
| C01 | ÉLEVÉE | CONFIRMÉ | RapportsScreen.js:468-497,504-515 (+ pointages/api.js:22-51, cf. F50) | Les rapports (journalier fallback et **Synthèse Paie**) s'appuient sur `listAll` plafonné à **500 pointages** ; au-delà, les logs sont silencieusement tronqués avant `buildPeriodPayrollSummary` | **Totaux de paie faux** (heures, retenues, net sous-estimés) pour les entreprises > ~500 pointages/période (30 employés × 1 mois ≈ 1 200+ pointages) | Pagination curseur complète côté serveur ou agrégation serveur | M |
| C02 | MOYENNE | CONFIRMÉ | RapportsScreen.js:500 + payrollCalc.js:356-370 (cap 62 j) vs Backend presences.js:43-55,86-94 (cap 31 j) | `enumerateDateRange` **tronque silencieusement à 62 jours** sans avertir l'utilisateur ; au-delà de 31 j, `GET /presences` renvoie 400 → `periodPresencesQuery` retombe sur `[]` → calcul 100 % client depuis les logs (sans `presences_jour`) | Périodes longues = données dégradées sans indication ; divergence écran vs serveur | Alerter + découper en tranches de ≤31 j | S |
| C03 | MOYENNE | CONFIRMÉ | RapportsScreen.js:1102-1110,1133-1169,386-390 | Bouton « Règles » (tolérance retard full/excess, majoration fériés ×1/1,5/2) visible pour **tout non-employé sans permission** (le technicien y a accès) ; écrit dans le store local `payroll_settings` (SecureStore) qui pilote les calculs de paie de l'appareil | Paramètres de paie modifiables sans contrôle ;cf. F51 (pas de persistances serveur) | Gate `gerer_presences=2` + migration serveur | S |
| C04 | FAIBLE | CONFIRMÉ | RapportsScreen.js:298 + 1931 ; même pattern dans ≥10 fichiers (Button.js:8, Card.js:8, CalendarPickerModal.js:59, SearchableEnterpriseSelect.js:28, EmployeeConsentModal.js:33, InstallationPvModal.js:47, ModuleScopeBar.js:20, NotificationBannerHost.js:43, PrivacyPolicyModal.js:37, QrCameraScannerModal.js:36…) | `let s` global de module **réassigné pendant le render** (`s = useThemeStyles(...)`) — render impur, état mutable partagé | Fragile (concurrent rendering, HMR, transitions de thème) ; marche aujourd'hui par chance | `const s = useThemeStyles(...)` local au composant | S |
| C05 | FAIBLE | CONFIRMÉ | RapportsScreen.js:1732-1746 | Bouton « Annuler la justification » **sans `disabled={justifMutation.isPending}`** (contrairement aux deux autres) → double-clic possible | PUTs simultanés (annuler×2) ; idempotent côté serveur mais sale | Ajouter disabled + guard | S |
| C06 | FAIBLE | CONFIRMÉ | RapportsScreen.js:1179-1185,1204-1217 | Champs date « Du/Au/Date » en **texte libre sans validation** (`onChangeText={setDate}`) ; valeurs invalides transmises aux requêtes → 400 → ErrorState | UX dégradée, erreurs serveur évitables | Valider AAAA-MM-JJ + DatePicker (CalendarPickerModal existe déjà) | S |
| C07 | MOYENNE | CONFIRMÉ | RapportsScreen.js:404-428 | Échec de `horaires()` ou `joursFeries()` → `catch { return [] }` **silencieux** : la paie continue avec horaires par défaut (8 h/j, 40 h/sem) et **zéro jour férié** → retenues/bonus faux sans indication | Totaux de paie erronés en cas de panne réseau partielle | Afficher un avertissement + bloquer l'export paie | S |
| C08 | ÉLEVÉE | CONFIRMÉ | UtilisateursScreen.js:448-470 + utilisateurs/api.js:16-35 vs Backend admin.js (13 routes : **pas de GET /:id/sites ni /:id/entreprises** ; SELECT liste admin.js:22 sans site_ids) | Modal « Portée » : getSites/getEntreprises → 404 → catch garde `inlineIds=[]` (jamais renvoyés par la liste) → modal **vide** ; « Enregistrer la portée » envoie `[]` → le serveur **efface toutes les affectations** et remet `portee='entreprise'` | **Perte de périmètre RH +élargissement d'accès** (portée sites → entreprise) d'un clic | Ajouter GET sites/entreprises côté serveur OU renvoyer site_ids dans la liste ; jamais sauvegarder un modal non chargé | S |
| C09 | ÉLEVÉE | CONFIRMÉ | employeeAccount.js:121,134-154 + UtilisateursScreen.js:247-258,290-299 + AuthContext.js:129-145 | **Mots de passe employees en clair dans AsyncStorage** (`ts_emp_credentials_v1`), écrits à chaque création/réinitialisation de compte ; **jamais effacés à la déconnexion** (logout ne vide que token/user/profile + push token) | Identifiants survivant aux comptes sur appareil partagé (réponse item 5 : 2 comptes se succédant = credentials du 1er toujours là) | SecureStore + purge logout + affichage unique | M |
| C10 | MOYENNE | CONFIRMÉ | employeeAccount.js:5-20 | `generateTempPassword` : fallback `Math.random()` si `globalThis.crypto` absent (cas Hermes/Android) → mots de passe provisoires **prévisibles** | Contournation possible des comptes employee | expo-crypto ou lib dédiée | S |
| C11 | FAIBLE | CONFIRMÉ | UtilisateursScreen.js:1065,1187 | Chips de rôle offrent **superadmin/technicien à tout porteur de gerer_utilisateurs=2** → serveur refuse (403 « Seul un superadmin peut attribuer ce rôle ») : UI trop permissive | Erreurs garanties, confusion | Masquer les rôles réservés | S |
| C12 | FAIBLE | CONFIRMÉ | UtilisateursScreen.js:1006-1011 | Bouton « Désactiver » **sans confirmation** (mutation directe au tap) | Désactivation accidentelle | Alert.confirm | S |
| C13 | FAIBLE | CONFIRMÉ | UtilisateursScreen.js:322-351 | `savePermsMutation` : PUT **séquentiels un par un**, non atomiques, sans rollback | État de droits partiel en cas d'échec mid-série | Batch/transaction côté serveur ou garde | S |
| C14 | ÉLEVÉE | CONFIRMÉ | PointeusesScreen.js:633-647 vs Backend pointeuses.js:306-321 | « Activer le mode maintenance » envoie `statut:'maintenance'` ; serveur n'accepte que `['actif','archive']` → **400 systématique** ; `en_maintenance` ignoré (colonne inexistante) | Feature cassée (activation impossible, désactivation OK) | Client : `mode:'maintenance'` seul ; serveur : champ dédié | S |
| C15 | MOYENNE | CONFIRMÉ | PointeusesScreen.js:52,309 + registry.js:93 + AuthContext.js:117 vs Backend pointeuses.js:164 (`device_type`) | Le client lit `type_appareil`/`code_bios`/`pairing_code`… champ serveur = `device_type` → **détection RFID/BIOMÉTRIQUE morte** hors mode module (lecteurs RFID mélangés aux pointeuses, labels erronés) — impact fonctionnel de F49 | UI équipements erronée | Aligner les noms (contrat unique) | S |
| C16 | FAIBLE | CONFIRMÉ | PointeusesScreen.js:600-720 (sans gate) vs 722-921 (`isSuperAdmin`) vs matrice §5 | Double désalignement : (a) Renommer/Déplacer/Maintenance visibles **sans `gerer_pointeuses=2`** (RH voir=1 → 403 garantis) ; (b) commandes SAV/BIOS/delete **réservées superadmin dans l'UI** alors que le serveur autorise `gerer_pointeuses=2` (technicien écarté d'une fonction légitime) | UX + fonctionnalité cachée | Gates `usePermission(GERER_POINTEUSES,2)` | S |
| C17 | FAIBLE | CONFIRMÉ | PointeusesScreen.js:883-892 vs Backend DELETE /pointeuses/:id (archive) | Libellé « Supprimer / révoquer **définitivement** » alors que le serveur **archive** (réversible) | Mensonge d'interface (heuristique de sécurité inversée) | Corriger le libellé | S |
| C18 | ÉLEVÉE | CONFIRMÉ | PointagesScreen.js:113-122 (list sans `limit`) + Backend utils.js:43 (défaut 100) | L'historique des pointages ne charge que les **100 plus récents** ; pagination locale (20/page), compteurs et **exports CSV/PDF** portent sur ce sous-ensemble silencieusement | « Historique » incomplet, exports faux pour >100 pointages | Paginer côté serveur (skip/limit) + total | M |
| C19 | MOYENNE | CONFIRMÉ | employes/api.js:27-41,56-79 vs Backend routes employes (absentes) | 3 méthodes clients sur des routes **inexistantes** : `findByDevice` (GET /employes/device/:id), `enrollMobile` (=F59), `revokeMobileDevice` ; les fallbacks 404/405 font `PUT {actif:true, archive:false, mobile_device_id:null}` → champs **hors whitelist serveur** → **no-op silencieux presenting succès** (réactivation d'employé archivé impossible en pratique) | Faux succès, fonctions mortes | Implémenter côté serveur ou retirer ; fallbacks should fail visibly | M |
| C20 | FAIBLE | CONFIRMÉ | PointeusesScreen.js:336,489,564-575 | `pairing_code` **affiché et copiable** dans l'UI (recherche incluse) — côté client de F25 | Surface d'exécution du code d'appairage élargie | Masquer par défaut (révélation ponctuelle) | S |
| C21 | ÉLEVÉE | CONFIRMÉ | EmployesScreen.js:343-351 (query sans `limit`) vs Backend employes.js GET / (paging défaut 100, utils.js:43) | La liste des employés ne charge que les **100 premiers** (ORDER BY nom) : filtrage/recherche/enrôlement/exports/`generateCompanyMatricule` travaillent sur cette liste tronquée | Employés >100 invisibles ; **exports CSV/PDF « Liste des employés » incomplets** ; matricules auto à collision possible | Pagination serveur + total | M |
| C22 | ÉLEVÉE | CONFIRMÉ | EmployesScreen.js:3515-3650 (modal creds + PDF), 3652-3760 (annuaire), 3761-3834 (export EN LOT CSV/PDF/impression/Share de TOUS les credentials), 3706 (Alert mdp), exportReports.js:88-91 (cache non nettoyé) | Gestion des identifiants : mots de passe en clair (C09) + **annuaire consultable/copiable** + « Fiche identifiants » **PDF avec colonne mot de passe** ("Document confidentiel") via Share/impression + **Alert** affichant le mdp en clair + fichiers PDF écrits dans le cache `FileSystem` sans purge | Exposition massive des credentials (partage OS, cache, captures d'écran) | Supprimer le stockage des mdp ; affichage une seule fois ; purge cache | M |
| C23 | ÉLEVÉE | CONFIRMÉ | exportReports.js:16-38 (`escapeCell`) | **Injection de formule CSV** : aucune neutralisation des cellules commençant par `=` `+` `-` `@` (noms employés, motifs, `detailCalcul`, matricules…) ; BOM + `;` + guillemets RFC4180 ✅ mais pas de préfixe `'`/tab | Formules exécutées à l'ouverture Excel (CSV) → exfiltration via HYPERLINK/WEBSERVICE, commande si DDE | Préfixer `'` ou tab les cellules danger ; (XLSX déjà sûr : chaînes) ; PDF sûr (escapeHtml ✅) | S |
| C24 | MOYENNE | CONFIRMÉ (versions) / PROBABLE (CVE) | package.json Mobile + Desktop : `"xlsx": "^0.18.5"` | Dépendance **abandonnée sur npm** depuis 0.18.5 ; CVE connues : CVE-2023-30533 (prototype pollution), CVE-2024-22363 (ReDoS) — corrections publiées uniquement via CDN SheetJS (0.19.3+/0.20.2+) ; `npm audit` non exécuté (voir §9) | Parsing de fichiers importés = surface d'attaque | Basculer sur la distribution SheetJS officielle ou exceljs | S |
| C25 | FAIBLE | CONFIRMÉ | EmployesScreen.js:2938-2949 (suppression empreinte), 3088-3096 (suppression tâche) | Actions destructives **sans confirmation** (icône poubelle → mutation directe) | Perte accidentelle d'empreintes/tâches | Alert.confirm | S |
| C26 | FAIBLE | CONFIRMÉ | spreadsheetImport.js:126-151,112-114 + EmployesScreen.js:1230-1336 | Import : type `*/*` accepté, **aucune limite de taille ni de lignes** (N POST séquentiels + N mots de passe provisoires dans UN batch AsyncStorage) ; bug salaire `.replace(',','.')` (1re occurrence seulement → « 1,200,000 » → NaN) ; **pas de déduplication** (ré-import = doublons) ; `taux_penalite_retard` non importable | Imports massifs = freeze/quota ; silaires perdus ; doublons | Limites + correction parse + dédup matricule | S |
| C27 | FAIBLE | CONFIRMÉ | EmployesScreen.js:2709-2710,2765-2799 | Horaires : heures en texte libre **sans validation client** HH:MM (seule la regex serveur renvoie 400) ; tolérance `Number()` sans borne max | Erreurs serveur évitables | Regex client + masque | S |
| C28 | FAIBLE | CONFIRMÉ | EmployesScreen.js:2800-2805 + payrollStore (saveHoraireLocalScope/enrichHorairesWithLocalScope) | Portée site/dépt des horaires **également stockée en local** (noms en cache) ; si l'horaire est modifié via autre app/web, le cache local périmé fausse l'affichage et les filtres `allowedSiteSet` | Données fantômes (famille F51) | Ne lire que le serveur ; invalider au refresh | S |
| C29 | FAIBLE | PROBABLE | exportReports.js:28-29,88-91 ; spreadsheetImport.js:226-229 | Fichiers exportés (CSV/XLSX/PDF **dont fiche identifiants**) écrits dans `cacheDirectory` sans purge ni chiffrement ; recoverables via sauvegarde appareil/app partages | Persistance de données sensibles au-delà de la session | Purge après partage | S |
| C30 | ÉLEVÉE | CONFIRMÉ | QrCodeModuleScreen.js:267-314,594-597,973-981,1297-1301,1448-1475 + employes/api.js:56-79 | « Enrôlement Mobile »/liaison d'appareil **entièrement mort** : `enroll-mobile` et `findByDevice` → 404 (le message d'erreur l'admet : « pas encore active sur le serveur ») ; `mobile_device_id`/`device_id` jamais renvoyés par le serveur → tout le monde « Non inscrit », UI `deviceMismatch` morte, dissociation = no-op ; **pourtant le pointage employé fonctionne via la session** → la liaison n'apporte AUCUNE sécurité (extension de F59) | Fonctionnalité vitrine morte ; liaison=nulle | Implémenter (table mobile_devices + enrôlement/révocation serveur) ou retirer l'UI | M |
| C31 | MOYENNE | CONFIRMÉ | QrCodeModuleScreen.js:866,914-923,1130-1148 + deviceGeo.js:102-108 | QR site **statique** `TSQR\|ent\|site` affiché en clair (« Code secours », « Copier code », affiche PDF) + **fallback collage manuel sans caméra** → payload copiable/rejouable par tous (face client de F53) | Pointage frauduleux par photo/copie du QR | QR signé HMAC+TTL côté serveur ; retirer le code secours en clair | M |
| C32 | FAIBLE | CONFIRMÉ | QrCodeModuleScreen.js:327-358 (`limit: 10`) | Bascule auto Entrée/Sortie déduite des **10 derniers pointages uniquement** → mal-bascule sur site actif (pointage du jour hors des 10) ; bascule manuelle disponible | Erreur entrée/sortie possible | S'appuyer sur le `type_pointage` déjà calculé serveur | S |
| C33 | FAIBLE | CONFIRMÉ | QrCodeModuleScreen.js:1271-1281 (`limit: 200`) | Liste des employés pour l'enrôlement mobile plafonnée à 200 (famille C21) | Employés invisibles pour liaison | Pagination serveur | S |
| C34 | FAIBLE | À VÉRIFIER | QrCodeModuleScreen.js:53-68,180-203 + utils/qrMatrix.js (336 l.) | **Générateur QR maison** (`generateQrMatrix`) : fiabilité de scannabilité et niveau de correction d'erreur non vérifiés | QR non scannables selon payload/appareil | Lib QR éprouvée (react-native-qrcode-svg) ou tests de scannabilité | S |
| C35 | FAIBLE | PROBABLE | SignaturePad.js:10-28 + complianceStore.js:300-302,337 | `svgMarkup` stocké en clair (AsyncStorage) puis **réinjecté brut** dans le HTML imprimé (consentement/PV) ; construction actuelle = coordonnées numériques (sûre), mais frontière de confiance = stockage local altérable → HTML arbitraire dans le renderer expo-print | Injection si stockage compromis | Ne stocker que les strokes ; reconstruire le SVG à l'impression | S |
| C-pos3 | — | — | EmployesScreen.js:2586-2604,2886-2908,2984-2992 ; exportReports.js:7-14,22-23,46-57,77-81 ; spreadsheetImport.js:15-29,40-58 ; QrCodeModuleScreen.js:159-192,1312-1325 | **Positif** : archivage employé avec confirmation ✅ ; enrôlement bloqué si pointeuse hors-ligne ✅ ; `escapeHtml` systématique PDF/impression/affiches ✅ ; CSV BOM+`;`+RFC4180 ✅ ; feuilles XLSX assainies ✅ ; mapping en-têtes FR/EN + dates Excel ✅ ; gates permissions sur actions ✅ ; scanner QR : debounce + validation caller + stall-detection ✅ ; dissociation avec confirmation ✅ ; QR SVG numérique (pas d'injection) ✅ | — | — | — |
| C40 | FAIBLE | CONFIRMÉ | LoginScreen.js:56-82 + employeeAccount.js:70-84 | `resolveLoginCandidates` : jusqu'à **3 candidats** d'identifiant essayés séquentiellement → jusqu'à 3 POST `/auth/login` par tentative (amplification brute-force sur serveur **sans rate-limit** F02 ; bruit de logs ×3) | Attaque par force brute facilitée côté serveur | Un seul candidat côté client (ou résolution serveur) | S |
| C41 | MOYENNE | CONFIRMÉ | qrMatrix.js:1-12,78-116 | QR **maison** : ECC **niveau L** seulement, versions 1-6, **troncature silencieuse au-delà de 134 octets** (`Math.min(bytes.length, spec.dataBytes - 2)`) → QR ≠ « code secours » affiché si payload long ; faible tolérance erreur sur affiche imprimée | QR non scannables / trompeurs | Lib QR éprouvée (ECC M+) ou garde-fou + test scannabilité | S |
| C42 | FAIBLE | CONFIRMÉ | ModulesScreen.js:28-32,138-148 | Comptage d'équipements par module via `p.type_appareil` (jamais renvoyé par le serveur, cf. C15) → **tous** les équipements comptés « biometrie » → avertissement de désactivation de module faux | Décision de désactivation de licence mal informée | Utiliser `device_type` | S |
| C43 | FAIBLE | CONFIRMÉ | src mobile entier (grep : i18n = 0 ; accessibilityLabel/Role = 6) | **Aucune i18n** (français en dur, formats `fr-FR`, FCFA en dur) ; **accessibilité quasi inexistante** (6 labels sur toute l'app, pas de roles/ordonnancement) | Exclusion partielle des utilisateurs ; marché non exportable | i18n (i18next) + labels a11y au fil de l'eau | M |
| C44 | MOYENNE | CONFIRMÉ | src mobile : 0 référence à ForgotPassword/ResetPassword vs Backend auth.js:391-512 (routes existantes) | **Aucun écran de mot de passe oublié/réinitialisation dans le client mobile** alors que le serveur expose les routes → fonctionnalité serveur morte, employé bloqué sans self-service (contournement : web/desktop ou admin) | Frustation employé, support RH | Brancher les écrans existants côté serveur (ou vérifier Desktop) | S |
| C45 | ÉLEVÉE | CONFIRMÉ | LiveActivityMonitor.js:22,128-468 | **Polling 10 s** en continu : `GET /pointages` (tout utilisateur avec voir_pointages, **employés inclus**), `GET /pointeuses` complet /10 s ; /30 s : `GET /admin/logs` (superadmin), `GET /employes` (**N+1 serveur**), `GET /horaires`, `GET /sites`, `GET /departements` — **sans backoff ni push** ≈ 20 req/min par app ouverte (~28,8 k/jour) sur Turso/Render free | Quota Turso + bande passante Render ; latence ; coût | Push (SSE/WS/Expo) ou ≥60 s + backoff + requêtes conditionnelles | M |
| C46 | FAIBLE | CONFIRMÉ | features/dashboard : api.js, components/ServerStatus.js, components/StatCard.js, screens/AdminDashboardScreen.js = **0 octet** (non importés) | 4 fichiers vides commités (résidus, famille F78) | Bruit, confusion | Supprimer | S |
| C-pos4 | — | — | LiveActivityMonitor.js:95-115,154-156 ; LoginScreen.js:153-159,173-183 ; ModulesScreen.js:60-75 | **Positif** : état du moniteur **réinitialisé au changement d'utilisateur** ✅ ; Sets bornés (300→150) ✅ ; polling coupé hors foreground ✅ ; indice « réveil serveur 30-45 s » ✅ ; politique de confidentialité accessible depuis le login ✅ ; désactivation de module avec équipement attaché → confirmation ✅ | — | — | — |
| C47 | ÉLEVÉE | CONFIRMÉ | RfidModuleScreen.js:162-174 (filtre `p.type_appareil`), 264-269 (modalReaders), 774-829 (capture live) vs Backend pointeuses.js:164 (`device_type`) | `rfidReaders` filtre sur `type_appareil` (champ **jamais renvoyé par le serveur**) → tableau **toujours vide** → « Capture en direct sur lecteur RFID » jamais proposée → **enrôlement de badge en direct mort** (saisie UID manuelle OK) ; liste lecteurs du module OK car compensée par `moduleFilter='rfid'` | Fonctionnalité RFID live inutilisable ; confusion RH | Utiliser `device_type` (contrat unique, cf. C15/F49) | S |
| C-pos5 | — | — | RfidModuleScreen.js:581,686,458-477,309-317 | **Positif** : actions badge gated `canWriteEmployes` ✅ ; retrait avec confirmation ✅ ; poll enrôlement 2,5 s arrêté à done ✅ ; détection collision UID client + index unique serveur ✅ ; badges inconnus → attribution rapide ✅ | — | — | — |

## 11. Ce que je n'ai pas pu lire (mobile — honnêteté)

- `EmployesScreen.js:3923-4238` (StyleSheet uniquement), `qrMatrix.js:121-336` (masquage/patterns — troncature et ECC confirmées sur 1-120).
- `AppNavigator.js` (751 l.) : rules ACCESS **extraites par grep** (l.95-139,163-211,228-255) mais pas lues ligne à ligne ; dashboards `DashboardScreen.js` (473), `SuperAdminDashboard.js` (734), `SuperAdminDashboardScreen.js` (86) : grep polling (refetchInterval 30/60 s) sans lecture complète ; `SitesDeptsScreen.js` (702), `EquipementsScreen.js` (778) : non lus ; écrans/hooks `entreprise`s : non lus ; `NotificationContext.js` (258) : non lu ; les 3 modals conformité (EmployeeConsentModal, InstallationPvModal, PrivacyPolicyModal) : non lus (F58/C35 connus via complianceStore) ; `notificationFeedback/Meta/Prefs`, `onboardingStorage`, `ThemeContext` : non lus.
- App de vocabulaire (F12), `assets/`, `dist/`, `.expo/`, `src.rar`/`src.zip` (F78) : exclus. `ForgotPasswordScreen`/`ResetPasswordScreen` : **inexistants** (C44 — grep 0).
- `npm audit --omit=dev` : **exécuté** ✅ (résultat : 1 high xlsx + 3 moderate minimatch/expo — C24/C43).

## 12. Questions ouvertes (client mobile)

- **QM1** : L'annuaire de credentials + export/en lot (C22) est-il une fonctionnalité assumée ? Quel est le circuit prévu pour remise des identifiants à l'employé ?
- **QM2** : Liaison d'appareil (C30/F59) : à implémenter (table `mobile_devices`) ou à retirer de l'UI ?
- **QM3** : Polling 10 s (C45) : intentionnel (UX temps réel) ou migration vers push Expo / ≥60 s + backoff ?
- **QM4** : Reset de mot de passe (C44) : prévu Web/Desktop uniquement ? (0 référence aussi côté desktop)
- **QM5** : `xlsx` (C24) : substitution par exceljs ou distribution officielle SheetJS (CDN) ?
- **QM6** : QR maison (C41) : conservé (avec ECC M + garde-fou troncature) ou lib éprouvée ?
- **QM7** : Paie/justifications/consentements locaux (C09/C28/F51) : échéance de migration serveur ?

## 3. Détail des critiques (mobile)

Le tableau §2 porte les preuves (fichier:lignes + impact + correctif). Top priorités : **C09/C22** (credentials en clair + annuaire + export en lot + PDF « confidentiel »), **C08** (modal Portée qui EFFACE les affectations et élargit l'accès), **C21** (liste employés tronquée à 100 → exports/payie faux), **C23** (injection formule CSV), **C30** (liaison d'appareil morte), **C45** (polling 10 s), **C47** (capture RFID live morte), **C14** (maintenance 400), **C18** (historique 100), **C24** (xlsx HIGH). Scénarios d'exploitation détaillés : F45/F58/F59 du rapport principal + C22 (poste partagé : le compte suivant récupère les identifiants du précédent depuis l'annuaire/AsyncStorage non purgé).

## 4. Contrôle d'accès UI vs matrice serveur (§5 rapport F)

- **Alignés ✅** : Recalculer présences (`gerer_presences=2`), actions employés (`gerer_employes=2/1`), horaires, jours fériés, modules (navigateur `ACCESS.menuModules`), reset pointages (superadmin explicite = serveur), badges (`canWriteEmployes`), enrôlement (`canUseBiometrie` = requireModule serveur).
- **UI trop permissive (→ 403/400 garantis)** : C03 (Règles paie sans gate), C11 (chips superadmin/technicien à tout porteur de gerer_utilisateurs=2), C16a (Renommer/Déplacer/Maintenance sans `gerer_pointeuses=2`), C14 (`statut:'maintenance'` rejeté serveur).
- **UI trop restrictive** : C16b (commandes SAV réservées superadmin alors que serveur autorise technicien `gerer_pointeuses=2`), C47 (lecteurs RFID jamais listés → capture live morte).
- **Contrats morts** : C19 (reactivate/findByDevice/revoke-mobile no-op), C30 (enroll-mobile 404), C08 (GET sites/entreprises inexistants).
- **Mensonges d'UI** : C17 (« révoquer définitivement » = archive serveur), C30 (« Non inscrits » pour tous car champs jamais renvoyés).

## 5. Exports (PDF/Excel/CSV/attestations)

Formats : CSV (BOM, `;`, RFC4180 — **pas de neutralisation `=` `+` `-` `@` → C23**), XLSX multi-feuilles (chaînes = sûr, noms de feuilles assainis ✅), PDF/impression (expo-print HTML + `escapeHtml` ✅), **PDF « fiche identifiants » avec mots de passe (C22)**, affiches QR (statiques C31, QR maison C41). Cas limites : liste vide → boutons disabled ✅ ; > 500 lignes → pas de limite d'export mais **données tronquées en amont (C01/C18/C21)** ⚠ ; accents → BOM/UTF-8 ✅ ; dates/heures → `fr-FR` fuseau **appareil** (pas celui du site) ⚠ ; montants → `formatCurrency` arrondis ✅ mais moteur **client** (F51) avec règles locales (C03/C28) → totaux susceptibles de différer d'un appareil à l'autre ; devises → multi-devises dans les synthèses ✅ mais formulaires figés « FCFA » ⚠. Comparaison Mobile↔Desktop : voir AUDIT_CLIENT_desktop.md §11.

## 6. Stockage, jetons, déconnexion (volet mobile)

JWT : **SecureStore ✅** (Keychain/Keystore). Logout purge : token/user/profile + clé push token. **Survit au logout** (AsyncStorage/SecureStore) : `ts_emp_credentials_v1` (**mots de passe**, C09), paie/tâches/règles/scope horaire/params RH/justifications locales (F51/C03/C28), consentements + PV (F58), file offline QR (F57), infos enrôlement mobile (C30), identifiant de dernière connexion, onboarding, thème. **2 comptes se succédant** : ScopeContext se réinitialise ✅ + état LiveActivityMonitor réinitialisé ✅ ; **mais** les stores ci-dessus survivent → le compte suivant voit les credentials/paie/consentements du précédent (C09/C22). À vérifier : logout mobile ne semble pas appeler `qc.clear()` (le desktop oui) → cache React Query potentiellement visible avant reload (À VÉRIFIER).

## 7. Composants sensibles (mobile)

`QrCameraScannerModal` ✅ solide (debounce scan, `validateCode` délégué, stall-detection 5,5 s, retry caméra, label a11y). `SignaturePad` : strokes → SVG **numérique** (pas d'injection ✅) mais `svgMarkup` stocké en clair et réinjecté brut à l'impression (C35). `generateQrMatrix` : maison, ECC-L, troncature 134 o (C41). `LiveActivityMonitor` : polling 10 s (C45). Non lus : ModuleScopeBar, SearchableEnterpriseSelect, CalendarPickerModal, les 3 modals conformité (→ §11).

## 8. Robustesse & erreurs (mobile)

`normalizeError` ✅ (status préservé, messages génériques). Client : timeout 30 s, **1 retry** sur 502/503/504/réseau (sauf /health), 401 → logout auto (sauf login + push register). Pas de gestion 429 (le serveur n'en émet pas — F02), pas de backoff polling (C45). Cold start : indice « réveil 30-45 s » ✅ + ErrorState avec retry ✅. **Double-clic « Valider mon pointage » : guardé** (`loading={checkingLocation || clockMutation.isPending || …}` + disabled ✅). File offline : renvoi sans `event_id` → doublons possibles (F57).

## 9. Dépendances (mobile) — `npm audit --omit=dev` EXÉCUTÉ

**4 vulnérabilités (1 high, 3 moderate)** : `xlsx *` **HIGH** — GHSA-4r6h-8v6p-xvw6 (prototype pollution) + GHSA-5pgg-2g8v-p4x9 (ReDoS), **« No fix available »** sur npm → C24 ; `minimatch 7.0.0-11.0.7` moderate ×2 (GHSA-g3hv-75wg-m249, GHSA-c859-jr93-m5j4) via `@expo/fingerprint` → `expo ≥53` (le « fix » proposé = downgrade expo@52, cassant — à attendre upstream). Doublons : aucun majeur (1 axios, 1 xlsx). Inutilisés (à confirmer par grep d'imports) : `expo-font`, `expo-system-ui`, `expo-application` probables. Versions framework récentes (Expo 58, RN 0.88.2, React 19.3) ✅.

## 10. Textes, formats, accessibilité (mobile)

**i18n : 0** — français en dur partout (UI + erreurs serveur cohérentes FR) ; formats `fr-FR` (dates/heures), `formatCurrency` séparateur espace ✅ ; « FCFA » figé dans les formulaires paie ⚠. **a11y : 6 labels** sur toute l'app (œil login, fermer scanner) — pas de `accessibilityRole`, ni ordre de focus, ni cibles tactiles vérifiées → C43. Aucun texte anglais résiduel détecté dans les écrans lus (hors code/identifiants).

_(§11 et §12 sont renseignés plus haut, juste après le tableau §2 — lignes 107-122.)_