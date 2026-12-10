const { app, BrowserWindow, Menu, shell, session, nativeTheme, dialog } = require('electron');
const fs = require('fs');
const path = require('path');

app.setName('TalentSphere');
if (process.platform === 'win32') {
  app.setAppUserModelId('com.talentsphere.desktop');
}

const STATE_FILE = path.join(app.getPath('userData'), 'window-state.json');
let autoUpdaterInstance = null;
let manualUpdateCheck = false;

function getAutoUpdater() {
  if (autoUpdaterInstance) return autoUpdaterInstance;
  try {
    const { autoUpdater } = require('electron-updater');
    autoUpdater.autoDownload = true;
    autoUpdater.autoInstallOnAppQuit = true;

    autoUpdater.on('update-not-available', () => {
      if (manualUpdateCheck) {
        manualUpdateCheck = false;
        dialog.showMessageBox(mainWindow || undefined, {
          type: 'info',
          title: 'Mises à jour TalentSphere',
          message: `TalentSphere (${app.getVersion()}) est déjà à jour.`,
        });
      }
    });

    autoUpdater.on('update-downloaded', async (info) => {
      manualUpdateCheck = false;
      const res = await dialog.showMessageBox(mainWindow || undefined, {
        type: 'info',
        buttons: ['Redémarrer maintenant', 'Plus tard'],
        defaultId: 0,
        cancelId: 1,
        title: 'Mise à jour prête',
        message: `La version ${info?.version || ''} de TalentSphere a été téléchargée.`,
        detail: 'Voulez-vous redémarrer l’application pour installer la mise à jour ?',
      });
      if (res.response === 0) {
        autoUpdater.quitAndInstall();
      }
    });

    autoUpdater.on('error', (err) => {
      if (manualUpdateCheck) {
        manualUpdateCheck = false;
        dialog.showMessageBox(mainWindow || undefined, {
          type: 'warning',
          title: 'Vérification impossible',
          message: 'Impossible de vérifier les mises à jour pour le moment.',
          detail: err?.message || '',
        });
      }
    });

    autoUpdaterInstance = autoUpdater;
    return autoUpdaterInstance;
  } catch {
    return null;
  }
}

function checkForDesktopUpdates(isManual = false) {
  if (!app.isPackaged) {
    if (isManual) {
      dialog.showMessageBox(mainWindow || undefined, {
        type: 'info',
        title: 'Mode développement',
        message: 'La mise à jour automatique s’active uniquement sur la version installée.',
      });
    }
    return;
  }
  const updater = getAutoUpdater();
  if (!updater) return;
  manualUpdateCheck = isManual;
  updater.checkForUpdates().catch(() => {
    manualUpdateCheck = false;
  });
}

function loadWindowState() {
  const defaults = { width: 1220, height: 820, isMaximized: false };
  try {
    if (!fs.existsSync(STATE_FILE)) return defaults;
    const raw = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
    return {
      width: Number.isFinite(raw.width) && raw.width >= 480 ? raw.width : defaults.width,
      height: Number.isFinite(raw.height) && raw.height >= 600 ? raw.height : defaults.height,
      x: Number.isFinite(raw.x) ? raw.x : undefined,
      y: Number.isFinite(raw.y) ? raw.y : undefined,
      isMaximized: Boolean(raw.isMaximized),
    };
  } catch {
    return defaults;
  }
}

function saveWindowState(win) {
  if (!win || win.isDestroyed()) return;
  try {
    const isMaximized = win.isMaximized();
    const bounds = isMaximized ? win.getNormalBounds() : win.getBounds();
    fs.writeFileSync(
      STATE_FILE,
      JSON.stringify({
        width: bounds.width,
        height: bounds.height,
        x: bounds.x,
        y: bounds.y,
        isMaximized,
      }),
      'utf8'
    );
  } catch {
    // Ignore disk write errors on quit
  }
}

function buildAppMenu() {
  const isMac = process.platform === 'darwin';
  const template = [
    ...(isMac
      ? [
          {
            label: app.name,
            submenu: [
              { role: 'about', label: 'À propos de TalentSphere' },
              {
                label: 'Vérifier les mises à jour...',
                click: () => checkForDesktopUpdates(true),
              },
              { type: 'separator' },
              { role: 'hide', label: 'Masquer' },
              { role: 'hideOthers', label: 'Masquer les autres' },
              { role: 'unhide', label: 'Tout afficher' },
              { type: 'separator' },
              { role: 'quit', label: 'Quitter TalentSphere' },
            ],
          },
        ]
      : []),
    {
      label: 'Fichier',
      submenu: [
        {
          label: 'Vérifier les mises à jour...',
          click: () => checkForDesktopUpdates(true),
        },
        { type: 'separator' },
        isMac
          ? { role: 'close', label: 'Fermer la fenêtre' }
          : { role: 'quit', label: 'Quitter' },
      ],
    },
    {
      label: 'Édition',
      submenu: [
        { role: 'undo', label: 'Annuler' },
        { role: 'redo', label: 'Rétablir' },
        { type: 'separator' },
        { role: 'cut', label: 'Couper' },
        { role: 'copy', label: 'Copier' },
        { role: 'paste', label: 'Coller' },
        { role: 'selectAll', label: 'Tout sélectionner' },
      ],
    },
    {
      label: 'Affichage',
      submenu: [
        { role: 'reload', label: 'Actualiser' },
        { role: 'forceReload', label: 'Forcer l’actualisation' },
        { type: 'separator' },
        { role: 'resetZoom', label: 'Zoom par défaut' },
        { role: 'zoomIn', label: 'Zoom avant' },
        { role: 'zoomOut', label: 'Zoom arrière' },
        { type: 'separator' },
        { role: 'togglefullscreen', label: 'Plein écran' },
        ...(process.env.ELECTRON_START_URL ? [{ role: 'toggleDevTools', label: 'Outils de développement' }] : []),
      ],
    },
    {
      label: 'Fenêtre',
      submenu: [
        { role: 'minimize', label: 'Réduire' },
        { role: 'zoom', label: 'Agrandir' },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

let mainWindow = null;

function createWindow() {
  const state = loadWindowState();
  const iconPath = path.join(__dirname, '..', 'assets', 'icon.png');

  mainWindow = new BrowserWindow({
    width: state.width,
    height: state.height,
    x: state.x,
    y: state.y,
    minWidth: 420,
    minHeight: 620,
    title: 'TalentSphere',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#0F1218' : '#F4F6FA',
    autoHideMenuBar: process.platform !== 'darwin',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: true,
    },
  });

  if (state.isMaximized) {
    mainWindow.maximize();
  }

  mainWindow.once('ready-to-show', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show();
    }
  });

  mainWindow.on('close', () => saveWindowState(mainWindow));
  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  const startUrl = process.env.ELECTRON_START_URL;
  if (startUrl) {
    mainWindow.loadURL(startUrl);
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    session.defaultSession.setPermissionRequestHandler((_webContents, permission, callback) => {
      const allowed = ['media', 'geolocation', 'clipboard-read', 'clipboard-sanitized-write'];
      callback(allowed.includes(permission));
    });

    buildAppMenu();
    createWindow();
    setTimeout(() => checkForDesktopUpdates(false), 4000);

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createWindow();
      }
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}
