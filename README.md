# TalentSphere

Application multiplateforme **TalentSphere** (gestion multi-entreprises, sites, modules et installation de pointeuses biométriques) disponible sur **Mobile (Expo / Android & iOS)**, **Web** et **Ordinateur (application bureau installable Electron avec mises à jour automatiques)**.

## Application Bureau (Windows, macOS, Linux)

### Lancer en mode bureau local
```bash
npm install
npm run desktop:dev
```

### Générer l’installateur pour votre ordinateur
- **Windows (`.exe` installateur NSIS + portable)** :
  ```bash
  npm run desktop:build:win
  ```
- **macOS (`.dmg` + `.zip`)** :
  ```bash
  npm run desktop:build:mac
  ```
- **Linux (`.AppImage` + `.deb`)** :
  ```bash
  npm run desktop:build:linux
  ```

### Publier une mise à jour automatique Desktop
1. Incrémentez `"version"` dans `package.json` (ex. `1.0.1`).
2. Créez un tag Git et poussez-le sur GitHub :
   ```bash
   git tag v1.0.1
   git push origin v1.0.1
   ```
Le workflow GitHub Actions (`.github/workflows/desktop-build.yml`) compile alors les installateurs et publie une GitHub Release ; les logiciels déjà installés téléchargent et proposent la mise à jour automatiquement.
