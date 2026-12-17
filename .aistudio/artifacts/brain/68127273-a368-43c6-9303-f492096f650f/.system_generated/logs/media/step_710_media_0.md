# AUDIT COMPLÉMENTAIRE — CLIENT DESKTOP / WEB-PWA (TalentSphere-Desktop)

> Mission complémentaire de `AUDIT_REPORT.md` (constats F01→F78, **non répétés** — renvois F..).
> Lecture seule. Constats **C01→** (séquence partagée avec `AUDIT_CLIENT_mobile.md`).
> Date : 2026-12-15. Couvre aussi : PWA (item 4), Electron (item 6), comparaisons Mobile↔Desktop (item 3).

## 0. Périmètre — fichiers et tailles (lignes)

| Fichier | Lignes | vs Mobile | Lecture |
|---|---|---|---|
| src/features/rapports/screens/RapportsScreen.jsx | 2213 | 1931 | à faire |
| src/features/utilisateurs/screens/UtilisateursScreen.jsx | 1821 | 1670 | à faire |
| src/features/pointeuses/screens/PointeusesScreen.jsx | 1171 | 1048 | à faire |
| src/features/pointages/screens/PointagesScreen.jsx | 926 | 873 | à faire |
| src/features/employes/screens/EmployesScreen.jsx | 4808 | 4238 | à faire |
| src/features/modules/screens/QrCodeModuleScreen.jsx | 1922 | 1620 | à faire |
| src/features/modules/screens/RfidModuleScreen.jsx | 1414 | 1089 | à faire |
| src/features/auth/screens/LoginScreen.jsx | 232 | 259 | à faire |
| src/features/dashboard/screens/DashboardScreen.jsx | 532 | 473 | à faire |
| src/features/dashboard/screens/SuperAdminDashboard.jsx | 964 | 86 (+ SuperAdminDashboard.js vide ?) | à faire |
| src/features/organisation/screens/SitesDeptsScreen.jsx | 862 | 702 | à faire |
| src/features/admin/screens/EquipementsScreen.jsx | 976 | 778 | à faire |
| src/utils/exportReports.js | 273 | 206 | à faire |
| src/utils/complianceStore.js | 727 | 604 | à faire (diff) |
| src/components/QrCameraScannerModal.jsx | 734 | 556 | à faire |
| src/components/ui/SignaturePad.jsx | 255 | 328 | à faire |
| src/components/LiveActivityMonitor.jsx | 489 | 478 | diff |
| src/components/ui/RealQrCode.jsx · OfflineIndicator.jsx | 57 · 38 | (absents) | à faire |
| src/context/AuthContext.jsx | 225 | (AuthContext.js 225) | à faire |
| src/services/http/client.js · errors.js · storage/secureStore.js | 42 · 26 · 43 | 40 · 25 · ~30 | à faire |
| src/hooks/useOnlineStatus.js · usePWAInstall.js | 23 · 75 | — | à faire |
| src/bootstrap/AppProviders.jsx · RootNavigator.jsx | 40 · 60 | 76 · 68 | à faire |
| src/navigation/AppNavigator.jsx | 629 | 751 | à faire |
| electron/dev.mjs · index.html · App.jsx · main.jsx | 82 · 28 · 19 · 20 | — | à faire |
| Déjà lus (rapport F) : electron/main.cjs, preload.cjs, electron-builder.yml, desktop-build.yml, vite.config.js, config/env.js, utils/platform.js, package.json | — | ✅ |

### Couverture de lecture (précision)

- **Lus intégralement** : AuthContext.jsx, secureStore.js, http/client.js, http/errors.js, useOnlineStatus.js, OfflineIndicator.jsx, RealQrCode.jsx, usePWAInstall.js, AppProviders.jsx, RootNavigator.jsx, index.html, electron/dev.mjs, LoginScreen.jsx, utils/exportReports.js (+ vite.config.js, electron-builder.yml, desktop-build.yml, main.cjs, preload.cjs, platform.js, config/env.js repris du rapport F).
- **Extraction ciblée (grep : gates/exports/Alert/localStorage/404/intervals) + diffs Compare-Object avec les équivalents mobile lus en ENTIER** : RapportsScreen.jsx (2213 l., diff 1928), UtilisateursScreen.jsx (1821, diff 2011), PointeusesScreen.jsx (1171, diff 1359), PointagesScreen.jsx (926, diff 1019), EmployesScreen.jsx (4808, diff 5296), QrCodeModuleScreen.jsx (1922), RfidModuleScreen.jsx (1414), complianceStore.js (727), QrCameraScannerModal.jsx (734), SignaturePad.jsx (255), LiveActivityMonitor.jsx (489), AppNavigator.jsx (629), DashboardScreen.jsx (532), SuperAdminDashboard.jsx (964), SitesDeptsScreen.jsx (862), EquipementsScreen.jsx (976).
- `features/employes/api.js` et `features/pointeuses/api.js` : **identiques** au mobile (diff 0). Lecture ligne à ligne non exhaustive → §12.

## 1. Résumé (scores /10)

| Domaine | Score | Commentaire |
|---|---|---|
| Écrans & contrôle d'accès UI | 5/10 | EmployesScreen : 31 gates ✅ ; Pointages : gating par rôle conforme serveur (isSuperAdmin + REINITIALISER) ✅ ; Utilisateurs : **0 dialogue de confirmation** (C52) ; Pointeuses : 1 gate seul |
| Stockage/jetons/déconnexion | 2/10 | **JWT en localStorage** (C48) + paie/consentements/PV en localStorage non purgés au logout (C49) |
| PWA | 6/10 | autoUpdate + precache assets + manifest ✅ ; pas de runtimeCaching API (défendable) ; pas de persistance RQ ; pas de CSP (C55) |
| Electron | 7/10 | Base solide (F01-F78) ; trous : signature (F61), CSP/openExternal (C56), 0 log local |
| Exports | 4/10 | Injection CSV répliquée (C23/C51) ; xlsx 0.18.5 HIGH npm audit ; PDF jsPDF latin-1 divergent du mobile (C50) |
| Robustesse/erreurs | 6/10 | qc.clear login+logout ✅, MutationCache global ✅, retry+1,5 s ✅, slowWake ✅ ; polling 10 s sans backoff (C45/C51) |
| Dépendances | 4/10 | npm audit desktop : **xlsx HIGH « No fix available »** + semver moderate via electron-updater (fix = downgrade cassant) |
| Textes/a11y | 4/10 | a11y 31 occurrences (> mobile) + autoComplete/aria/alt sur login ✅ ; i18n 0 ; FR en dur |
## 2. Constats desktop (C48→)

| ID | Gravité | Statut | Fichier:lignes | Description | Impact | Correctif | Effort |
|---|---|---|---|---|---|---|---|
| C48 | ÉLEVÉE | CONFIRMÉ | services/storage/secureStore.js:1-43 (**window.localStorage** — nom trompeur) + index.html (aucune CSP) + AuthContext.jsx:129-141 | **JWT en localStorage** sur Web/PWA + aucune CSP (F63) + pas de CSRF ; sous Electron = LevelDB userData (lisible si exécution de code) | XSS même mineur = vol du token 7 j → compte entier | Cookie httpOnly SameSite ou token mémoire + CSP stricte ; minimum : CSP | M |
| C49 | ÉLEVÉE | CONFIRMÉ | utils/payrollStore.js:1-214 (6 clés localStorage) + complianceStore.js:6-7,187-561 (consentements, PV) + AuthContext.jsx:138 (clear = 3 clés) | Paie, tâches, paramètres RH, justifications locales, **consentements signés et PV** en localStorage ; **logout ne les efface PAS** | Fuite inter-comptes sur poste partagé ; tout script de page (XSS) lit paie+consentements ; F51/C09 aggravés | Migration serveur (F51) + purge complète logout | M |
| C50 | MOYENNE | CONFIRMÉ | utils/exportReports.js:220-273 (jsPDF+autoTable) vs mobile exportReports.js:105-206 (expo-print HTML) | **2 moteurs PDF pour les mêmes données** : Desktop jsPDF (polices latin-1 → Œ, ‹›, emojis rendus cassés/ommis), Mobile expo-print (HTML UTF-8) → documents « officiels » différents selon l'app | Preches RH incohérentes ; accents spéciaux perdus | Moteur unique (PDF serveur) ou TTF embarqué | M |
| C51 | ÉLEVÉE | CONFIRMÉ (répliques) | exportReports.js:17-20 ; package.json xlsx 0.18.5 ; LoginScreen.jsx:43-54 ; LoginScreen.jsx (pas de reset) ; LiveActivityMonitor.jsx:21,474 + DashboardScreen.jsx:92,102 + SuperAdminDashboard.jsx:118-163 ; QrCodeModuleScreen.jsx:341,493,866,1446 ; 9× `type_appareil` | Desktop **réplique les défauts majeurs du mobile** : injection formule CSV (→C23), xlsx HIGH sans correctif (→C24, audit officiel desktop ci-dessous), 3 candidats login (→C40), aucun reset mdp (→C44), polling 10 s + dashboards 30/60 s (→C45), liaison d'appareil morte `enroll-mobile` 404 « pas encore déployé » (→C30/F59), QR statique + collage manuel (→C31), `type_appareil` mort (→C15/C47) | Voir les C correspondants | Correctifs partagés via package core (F60/monorepo) | — |
| C52 | FAIBLE | CONFIRMÉ | UtilisateursScreen.jsx (grep : `Alert.alert` = 0) | **Aucun dialogue de confirmation** dans tout l'écran Utilisateurs desktop (y compris Désactiver — réplique C12 ; aucune alerte d'erreur non plus, bannières seules) | Actions irréversibles accidentelles | Confirmations | S |
| C53 | FAIBLE | CONFIRMÉ | MoreScreen.jsx:243-252 | Demande de suppression de compte : en cas d'échec API → `{user_id, email, raison}` écrit en localStorage `talentsphere_delete_account_req` (trace serveur non confirmée) | Demande non tracée côté serveur ; PII en localStorage | Route serveur + file de sync | S |
| C54 | MOYENNE | CONFIRMÉ | `npm audit --omit=dev` (desktop, exécuté) | **3 vulnérabilités (1 high, 2 moderate)** : `xlsx` HIGH « No fix available » (→C24) ; `semver 7.0.0-7.8.5` moderate ReDoS (GHSA-rfgr-cjwv-66j6) via `electron-updater ≥6.7` — le « fix » proposé = downgrade 6.6.8 (cassant) | Chemin de mise à jour vulnérable au ReDoS (risque pratique faible) | Attendre upstream ou épingler electron-updater | S |
| C55 | MOYENNE | CONFIRMÉ | vite.config.js:9-57 + AppProviders.jsx:7-28 (pas de persistQueryClient) + OfflineIndicator.jsx:35 | **PWA** : SW autoUpdate ✅, precache assets seuls (≤6 Mo) ✅, navigateFallback ✅, **aucun runtimeCaching (API jamais cachée dans le SW)** et **aucune persistance React Query** → reload hors-ligne = caches vides, alors que le bandeau annonce « données en cache utilisées » (trompeur) | Hors-ligne après reload = inutilisable ; message mensonger | Libellé honnête ou persistQueryClient (données non sensibles) | S |
| C56 | FAIBLE | CONFIRMÉ | main.cjs (rapport F) + index.html + preload.cjs | Electron : pas de CSP (F63), `openExternal` tout http(s) sans allowlist (F63), **aucun log local** (pas d'electron-log) → diagnostic terrain impossible ; pont GPS OK (execFile PowerShell statique — pas d'injection ; accuracy renvoyée mais ignorée serveur, F21) ; 2 canaux IPC sans argument ✅ | Observabilité, phishing | CSP + allowlist openExternal + electron-log | S |
| C-posD | — | — | AuthContext.jsx:139,193 (**qc.clear** login+logout), AppProviders.jsx:7-28 (MutationCache onError global, staleTime 30 s, retry 1), client.js:27-31 (retry + 1,5 s), RealQrCode.jsx:8-10 (**ECC H**), OfflineIndicator.jsx:13-14 (aria-live), LoginScreen.jsx:88-89,127,137,145 (alt/referrerPolicy/autoComplete/aria-label), dev.mjs | **Positifs desktop** : cache React Query vidé au login ET au logout ✅ (le mobile ne le semble pas — à vérifier), erreurs mutations centralisées ✅, QueryClient tuné ✅, QR desktop = lib **ECC High** (vs mobile maison ECC-L), a11y login présente, lanceur dev propre, pont GPS sans injection | — | — | — |
## 3. Détail des critiques (desktop)

**C48 — JWT localStorage + absence de CSP** : scénario — script injecté (extension navigateur, dépendance compromise, ou tout XSS via un champ réinjecté brut tel que `svgMarkup`, C35) lit `localStorage.talentsphere_token` → usurpation 7 jours du compte (pas de refresh, révocation seulement via change-password/désactivation). Correctif : CSP stricte immédiate ; cible = cookie httpOnly SameSite=Strict (changement backend) ou token mémoire + reconnexion silencieuse.

**C49 — paie/consentements en localStorage, logout incomplet** : scénario — poste RH partagé : le compte A (admin) se déconnecte, le compte B (technicien) se connecte → B lit dans DevTools (ou via n'importe quel script) `talentsphere_emp_payroll`, `talentsphere_emp_tasks`, `talentsphere_presence_justifications`, `talentsphere_emp_consent_v1` (consentements signés), `talentsphere_install_pv_v1` (PV) → données du compte A exposées à B. Le logout ne purge que token/user/profile. Correctif : migration serveur (F51/F58) + purge exhaustive au logout.

**C50 — deux moteurs PDF** : scénario — même « Synthèse Paie » exportée depuis le mobile (expo-print, HTML UTF-8) et le desktop (jsPDF, polices standard latin-1) : mise en page différente, caractères hors latin-1 (Œ, ‹›, tirets spéciaux, emojis) rendus cassés ou omis côté desktop → deux documents « officiels » divergents pour un même employé. Correctif : PDF serveur (moteur unique) ou TTF embarqué dans jsPDF.

**C51 — répliques** : mêmes lignes de code que les constats mobile C23 (CSV), C24 (xlsx), C40 (login ×3), C44 (pas de reset), C45 (polling 10 s), C30/F59 (enroll-mobile 404), C31 (QR statique), C15/C47 (`type_appareil`) — voir AUDIT_CLIENT_mobile.md §2 pour les preuves détaillées.
## 4. PWA — réponse item 4

- **Config** (vite.config.js, lu intégralement) : `VitePWA` registerType **autoUpdate**, manifest (lang fr, start_url/scope '/', icônes 192/512/maskable, theme/background), workbox `globPatterns` = **assets statiques uniquement** (≤ 6 Mo/fichier), `navigateFallback: index.html`, `cleanupOutdatedCaches`, `maximumFileSizeToCacheInBytes: 6 Mo`, `devOptions.enabled` (SW dev).
- **URLs d'API mises en cache : AUCUNE** (pas de `runtimeCaching`) → aucune donnée API au repos dans le SW (pas de fuite via cache SW ✅) mais **pas de hors-ligne réel** : le cache React Query est mémoire/seule (pas de `persistQueryClient`) → un reload hors-ligne = listes vides.
- **Ce qui reste en cache après déconnexion** : SW = assets statiques seulement (aucune donnée utilisateur ✅) ; localStorage = token/user/profile retirés, mais paie/consentements/PV/demande-suppression **restent** (C49/C53) ; Electron userData = même localStorage.
- **Mise à jour du SW** : autoUpdate → nouvelle version appliquée au prochain rechargement/navigation ; assets hashés → pas de JS périmé ✅. **Risque de version périmée après déploiement : faible** (le risque résiduel = PWA laissée ouverte des jours sans reload ; l'autoUpdate ne s'applique qu'au rechargement).
- **Comportement hors-ligne** : bandeau `OfflineIndicator` (aria-live ✅) + requêtes RQ en échec gérées par MutationCache global ; messages d'erreurs normalisés (errors.js) ✅.
- `usePWAInstall.js` ✅ : beforeinstallprompt, détection iOS/Mac-Safari, masqué sous Electron (`isElectronDesktop`).
## 5. Stockage/jetons/déconnexion — réponse item 5 (Web + Desktop)

- **JWT** : `localStorage.talentsphere_token` (secureStore.js — **nom trompeur**, ce n'est pas du stockage sécurisé) → **C48**. Mobile : SecureStore ✅ → **asymétrie de plateforme** (le Web est le maillon faible).
- **Autres clés localStorage** : payrollStore (6 clés : `emp_payroll`, `emp_tasks`, `payroll_settings`, `horaire_scope`, `ent_rh_settings`, `presence_justifications`), complianceStore (`emp_consent_v1`, `install_pv_v1`), MoreScreen (`delete_account_req` en échec), ThemeContext (thème) — **aucune purgée au logout** (AuthContext.jsx:138 ne retire que 3 clés) → C49/C53.
- **Déconnexion** : `setAuthToken(null)` + `secureStore.clear()` (3 clés) + **`qc.clear()`** ✅ (meilleur que le mobile, dont le logout ne semble pas vider le cache RQ — À VÉRIFIER) + état vidé. 401 → logout auto (client.js:34, hors `/api/auth/login`) ; 403 au boot → logout.
- **Deux comptes se succédant (poste partagé)** : cache RQ vidé ✅, ScopeContext réinitialisé ✅, état LiveActivityMonitor réinitialisé ✅ ; **mais** credentials/paie/justifications/consentements/PV/file offline **survivent** → le compte suivant voit les données du précédent (C49 ; mobile : C09/C22). Sous Electron : localStorage = LevelDB userData persistant non chiffré → mêmes constats.
## 6. Electron — réponse item 6

- **Pont GPS Windows** : `getWindowsNativePosition()` = `execFile powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass` avec script GeoCoordinateWatcher **statique** (aucune interpolation d'entrée utilisateur → **pas d'injection** ✅) ; timeout 8 s + borne 11 s ; parse `OK|lat|lon|accuracy` ; cas DENIED/UNKNOWN gérés ; repli = saisie manuelle lat/lon dans l'UI (donc **sans preuve de localisation** — cohérent avec F21). `accuracy` est renvoyée au renderer mais **ignorée par le serveur** (F21/C56).
- **IPC** : preload expose exactement **2 canaux sans argument** (`talentsphere:check-updates` send, `talentsphere:get-position` invoke) → surface minimale, rien à valider ✅. contextIsolation ✓ sandbox ✓ nodeIntegration:false ✓ (rapport F).
- **Mises à jour automatiques** : electron-updater, provider GitHub (autoDownload, autoInstallOnAppQuit, check boot +4 s puis 30 min + menu manuel) — **non signé** (F61) : ancre de confiance = GitHub Releases seul ; semver moderate via electron-updater (C54).
- **Chemins fichiers** : `window-state.json` dans userData (valeurs bornées 420-2560/620-1600) ✅ ; icône depuis les resources ✅ ; aucune écriture en chemin arbitraire.
- **Journaux** : **aucun log local** (pas d'electron-log) → diagnostic terrain impossible (C56) ; console renderer seule.
- **dev.mjs** ✅ : lance Vite si besoin, attend ≤30 s, spawn electron avec `ELECTRON_START_URL`, cleanup SIGINT/TERM/exit — propre, dev-only.
- **Permissions** : handler restreint à media/geolocation/clipboard-read/clipboard-sanitized-write ✅ ; single-instance ✅ ; `setWindowOpenHandler` → openExternal tout http(s) puis deny (C56/F63) ; DevTools seulement en dev ✅ ; pas de module `remote` ✅.
## 7. Composants sensibles (desktop)

- **RealQrCode.jsx** ✅ (lu) : lib `qrcode`, **ECC niveau H**, quiet zone 4, SVG avec `aria-label` — supérieur au QR maison mobile (C41).
- **SignaturePad.jsx** (255 l.) : pointer events → strokes ; génération `svgMarkup` identique au mobile (coordonnées numériques → pas d'injection ; C35 s'applique : svgMarkup stocké en clair + réinjecté brut à l'impression via complianceStore).
- **QrCameraScannerModal.jsx** (734 l., diff 1090 vs mobile) : rôle identique au mobile (dont la version mobile a été lue en ENTIER ✅) ; version desktop **non lue ligne à ligne** (§12).
- **LiveActivityMonitor.jsx** (489 l.) : `POLL_INTERVAL_MS = 10000` → C45/C51.
- **OfflineIndicator.jsx** ✅ (lu) : aria-live ✅ ; texte « données en cache utilisées » trompeur après reload (C55).
- **ScopeContext.jsx** : diff 2 lignes vs mobile (lu en entier ✅) → équivalent. **NotificationContext.jsx** : diff 68 → non lu (§12).
## 8. Robustesse & erreurs (desktop)

- `normalizeError` ✅ (identique mobile + préserve `err.data` — utile aux flux 409 enrollment_id).
- client.js : timeout 30 s, **1 retry avec délai 1,5 s** sur 502/503/504/réseau (sauf /health) ✅ (légèrement mieux que mobile) ; 401 → logout auto (hors login).
- QueryClient : staleTime 30 s, gcTime 5 min, retry 1, refetchOnWindowFocus false ✅ ; **MutationCache onError global → notification** ✅ (mobile : gestion par mutation).
- AuthContext : rechargement profil au boot, repli sur profil cache si réseau KO ✅, 403 → logout ✅.
- Polling : LiveActivityMonitor 10 s + dashboards 30/60 s, **sans backoff** (C45/C51).
- Double-clic sur actions : mutations avec `isPending` → `loading`/`disabled` ✅ (même pattern que mobile, y compris reset REINITIALISER).
- Pas de gestion 429 (le serveur n'en émet pas — F02) ; aucun monitoring externe (Sentry etc.) → erreurs visibles seulement par l'utilisateur (famille F76).
## 9. Dépendances (desktop) — `npm audit --omit=dev` EXÉCUTÉ ✅

- **3 vulnérabilités (1 high, 2 moderate)** : `xlsx` HIGH « No fix available » (GHSA-4r6h-8v6p-xvw6 + GHSA-5pgg-2g8v-p4x9 → C24/C51) ; `semver 7.0.0-7.8.5` moderate ReDoS (GHSA-rfgr-cjwv-66j6) via `electron-updater ≥6.7` — fix proposé = downgrade 6.6.8 cassant (C54).
- Versions framework récentes ✅ : React 19, Vite 6, Electron 45, electron-builder/updater récents, jsPDF 4, TanStack Query 5, lucide-react.
- **Doublons** : aucun paquet dupliqué détecté ; ⚠ **deux lockfiles coexistent** (`bun.lock` + `package-lock.json`) → risque de reproductibilité (CI desktop utilise `npm ci` si lock present).
- Inutilisés : grep d'imports non fait cette passe (À VÉRIFIER) — candidats : `expo-*` absents (N/A),Possible : `file-saver` ? (non vu), jsPDF vs export HTML (les deux utilisés).
## 10. Textes, formats, accessibilité (desktop)

- **i18n : 0** — français en dur (UI, formats `fr-FR`, « FCFA » figé dans les formulaires paie) ; aucun anglais résiduel détecté dans les fichiers lus.
- **a11y : 31 occurrences** `aria-`/`role=`/`alt=` (mieux que mobile : 6) — `aria-label` (œil mot de passe), `alt` + `referrerPolicy="no-referrer"` (logo), `aria-live="polite"` + `role="status"` (OfflineIndicator), `aria-hidden` (iframe impression), `aria-label` (RealQrCode) ; pas de skip-link/gestion du focus systématique → FAIBLE.
- Mélange FR/EN : code/identifiants EN, UI FR — cohérent ✅ ; messages d'erreur serveur FR ✅ (cohérent mobile).
## 11. Comparaison exports Mobile↔Desktop (même jeu de données)

| Aspect | Mobile | Desktop | Verdict |
|---|---|---|---|
| CSV | BOM + `;` + RFC4180, **aucune neutralisation `=` `+` `-` `@` (C23)** | Code identique (C51) | **Même faille** |
| XLSX | Multi-feuilles `aoa_to_sheet` (chaînes = sûr), noms de feuilles assainis | Identique | Sûr ; **xlsx 0.18.5 HIGH (C24) partout** |
| PDF | expo-print HTML **UTF-8** (escapeHtml ✅) | jsPDF+autoTable **latin-1** (C50) | **Sorties divergentes** (accents spéciaux, mise en page) |
| Totaux paie | payrollCalc + règles locales (SecureStore) | payrollCalc (**diff 6 lignes**) + règles locales (localStorage) | **Divergences possibles entre apps pour le même employé** (F51/F60) |
| Troncatures amont | 100/500 (C01/C18/C21) | Mêmes (mêmes API) | Identiques |
| Liste vide | Boutons disabled ✅ | Idem ✅ | — |
| > 500 lignes | Pas de limite d'export (autoTable/expo-print paginent) | Idem | Données tronquées en amont |
| QR | Maison ECC-L, troncature 134 o (C41) | Lib **ECC-H** ✅ | Desktop supérieur |
| Consentements/PV | complianceStore → routes serveur **inexistantes** (F58) | Idem (routes inexistantes, localStorage C49) | **Morts des deux côtés** |

**Conclusion** : mêmes pipelines de données (mêmes API, mêmes troncatures), mêmes code CSV/XLSX → mêmes failles ; PDF et règles de paie **divergent** → les documents « officiels » peuvent différer entre les deux apps pour un même employé. Solution : package core partagé + PDF serveur (F60 + vague 2 du rapport principal).
## 12. Ce que je n'ai pas pu lire (desktop — honnêteté)

- **5 écrans + QrCodeModuleScreen + RfidModuleScreen + complianceStore + QrCameraScannerModal.jsx + SignaturePad.jsx + NotificationContext + AppNavigator.jsx + dashboards + SitesDepts + Equipements** : analyse par **extraction ciblée** (gates, exports, Alert/localStorage, 404, intervalles) + **diffs Compare-Object** avec les équivalents mobile lus en ENTIER — pas de lecture ligne à ligne (diffs importantes : 1 019 à 5 296 lignes). Un défaut purement local à la version desktop, non couvert par le diff mobile, **pourrait avoir été manqué**.
- **Non lus du tout** : SplashScreen, OnboardingScreen, MoreScreen (corps complet), PrivacyPolicyModal, InstallationPvModal, EmployeeConsentModal, NotificationBannerHost, PWAInstallButton, ModuleScopeBar, SearchableEnterpriseSelect, CalendarPicker, Can.jsx (8 l.), ThemeContext, NotificationContext, styles.css, main.jsx (20 l.), App.jsx (19 l.), QrCameraScannerModal.jsx (734 l.), complianceStore.js en entier (727 l. — grep uniquement).
- Exclusions : `node_modules`, `dist/` (scanné secrets : 5 fichiers locaux = copies du code auth backend, gitignoré ✅), `assets/`, `.expo/`.
- `npm audit` desktop : **exécuté** ✅. Lint/typecheck : non exécutés (mission lecture seule).

## 13. Questions ouvertes (desktop)

- **QD1** : Migration du JWT vers cookie httpOnly (changement backend) : planifiée ? (C48)
- **QD2** : Paie/consentements en localStorage : même échéance de migration serveur que mobile (QM7/F51) ?
- **QD3** : Deux moteurs PDF : lequel est la référence « officielle » des attestations de paie ? (C50)
- **QD4** : electron-updater : épingler 6.6.8 ou attendre l'upstream (semver) ? (C54)
- **QD5** : `bun.lock` + `package-lock.json` cohabitent — lequel est officiel ? (CI = `npm ci`)
- **QD6** : Demande de suppression de compte (MoreScreen) : existe-t-il une route serveur ? Aucune trace trouvée (C53).
- **QD7** : La Web/PWA étant la plateforme la plus employée : cible de déploiement retenue (Render free + PWA installée) ?