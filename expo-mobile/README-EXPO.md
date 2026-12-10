# TalentSphere — Application Mobile Expo & Builds EAS

Ce dossier contient l'application React Native / Expo prête à être compilée avec **EAS Build** et mise à jour à distance avec **EAS Update**.

## 1. Prérequis (à faire une seule fois)

```bash
npm install
npm install -g eas-cli
eas login
```

## 2. Générer l'application installable (EAS Build)

- **Android (`.apk` installable directement sur téléphone)** :
  ```bash
  npm run build:android:apk
  ```
- **Android (`.aab` pour Google Play Store)** :
  ```bash
  npm run build:android:aab
  ```
- **iOS (distribution interne / testeurs enregistrés)** :
  ```bash
  eas device:create
  npm run build:ios:preview
  ```
- **iOS (TestFlight / App Store)** :
  ```bash
  npm run build:ios:prod
  ```

## 3. Pousser une mise à jour à distance (sans refaire d'APK)

- **Sur les APK de test (`preview`)** :
  ```bash
  npm run update:preview "Description de la mise a jour"
  ```
- **En production (`production`)** :
  ```bash
  npm run update:prod "Description de la mise a jour"
  ```
*(Note : si vous modifiez le nom, l'icône ou ajoutez un module natif dans `app.json`, relancez un `eas build`.)*

## 4. Lancer en développement local

```bash
npx expo start --clear
```
