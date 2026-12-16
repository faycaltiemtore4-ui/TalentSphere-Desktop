const { app, BrowserWindow, Menu, shell, session, nativeTheme, dialog, ipcMain } = require('electron');
const { execFile } = require('child_process');
const fs = require('fs');
const path = require('path');

app.setName('TalentSphere');
if (process.platform === 'win32') {
  app.setAppUserModelId('com.talentsphere.desktop');
}

const STATE_FILE = path.join(app.getPath('userData'), 'window-state.json');
const LOG_DIR = path.join(app.getPath('userData'), 'logs');
const LOG_FILE = path.join(LOG_DIR, 'main.log');
const MAX_LOG_BYTES = 512 * 1024;
const ALLOWED_EXTERNAL_HOSTS = new Set([
  'github.com',
  'www.github.com',
  'pointeuse-backend-tlh8.onrender.com',
]);

function writeMainLog(level, message, meta = '') {
  try {
    if (!fs.existsSync(LOG_DIR)) {
      fs.mkdirSync(LOG_DIR, { recursive: true });
    }
    if (fs.existsSync(LOG_FILE) && fs.statSync(LOG_FILE).size > MAX_LOG_BYTES) {
      const prev = `${LOG_FILE}.1`;
      if (fs.existsSync(prev)) fs.unlinkSync(prev);
      fs.renameSync(LOG_FILE, prev);
    }
    const line = `[${new Date().toISOString()}] [${level}] ${message}${meta ? ` | ${meta}` : ''}\n`;
    fs.appendFileSync(LOG_FILE, line, 'utf8');
  } catch {
    // Ignore local log write errors
  }
}

function isAllowedExternalUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const host = parsed.hostname.toLowerCase();
    if (ALLOWED_EXTERNAL_HOSTS.has(host)) return true;
    if (host.endsWith('.github.com') || host.endsWith('.githubusercontent.com')) return true;
    if (process.env.ELECTRON_START_URL) {
      try {
        const devHost = new URL(process.env.ELECTRON_START_URL).hostname.toLowerCase();
        if (host === devHost) return true;
      } catch {
        // ignore invalid start url
      }
    }
    return false;
  } catch {
    return false;
  }
}

let autoUpdaterInstance = null;
let manualUpdateCheck = false;
let isCheckingUpdate = false;
let updateDownloaded = false;

function getAutoUpdater() {
  if (autoUpdaterInstance) return autoUpdaterInstance;
  try {
    const { autoUpdater } = require('electron-updater');
    autoUpdater.autoDownload = true;
    autoUpdater.autoInstallOnAppQuit = true;

    autoUpdater.on('update-not-available', () => {
      isCheckingUpdate = false;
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
      isCheckingUpdate = false;
      updateDownloaded = true;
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
      isCheckingUpdate = false;
      writeMainLog('ERROR', 'autoUpdater error', err?.message || '');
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
  if (updateDownloaded && !isManual) return;
  if (isCheckingUpdate) return;
  const updater = getAutoUpdater();
  if (!updater) return;
  manualUpdateCheck = isManual;
  isCheckingUpdate = true;
  updater.checkForUpdates().catch(() => {
    isCheckingUpdate = false;
    manualUpdateCheck = false;
  });
}

function getWindowsNativePosition() {
  return new Promise((resolve) => {
    if (process.platform !== 'win32') {
      resolve({
        ok: false,
        error: 'Activez la localisation ou saisissez les coordonnées latitude/longitude.',
      });
      return;
    }
    const psScript = [
      'Add-Type -AssemblyName System.Device;',
      '$w = New-Object System.Device.Location.GeoCoordinateWatcher([System.Device.Location.GeoPositionAccuracy]::High);',
      'try {',
      '  $w.Start();',
      '  $limit = (Get-Date).AddSeconds(8);',
      '  while ($w.Status -ne "Ready" -and $w.Permission -ne "Denied" -and (Get-Date) -lt $limit) { Start-Sleep -Milliseconds 200 };',
      '  if ($w.Permission -eq "Denied") { Write-Output "DENIED"; exit 0 };',
      '  $c = $w.Position.Location;',
      '  if ($c.IsUnknown) { Write-Output "UNKNOWN"; exit 0 };',
      '  Write-Output ("OK|" + $c.Latitude.ToString([System.Globalization.CultureInfo]::InvariantCulture) + "|" + $c.Longitude.ToString([System.Globalization.CultureInfo]::InvariantCulture) + "|" + [math]::Round($c.HorizontalAccuracy));',
      '} finally { $w.Stop(); $w.Dispose(); }',
    ].join(' ');

    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', psScript],
      { timeout: 11000 },
      (err, stdout) => {
        if (err) {
          writeMainLog('WARN', 'Windows native geolocation failed', err?.message || '');
          resolve({
            ok: false,
            error: 'Localisation Windows indisponible. Saisissez les coordonnées GPS manuellement.',
          });
          return;
        }
        const out = String(stdout || '').trim();
        if (out.startsWith('OK|')) {
          const [, latStr, lonStr, accStr] = out.split('|');
          const latitude = Number(latStr);
          const longitude = Number(lonStr);
          if (Number.isFinite(latitude) && Number.isFinite(longitude)) {
            resolve({
              ok: true,
              latitude: Number(latitude.toFixed(6)),
              longitude: Number(longitude.toFixed(6)),
              accuracy: Number.isFinite(Number(accStr)) ? Number(accStr) : 50,
            });
            return;
          }
        }
        if (out === 'DENIED') {
          resolve({
            ok: false,
            error: 'Activez la localisation dans Paramètres Windows > Confidentialité > Localisation.',
          });
          return;
        }
        resolve({
          ok: false,
          error: 'Position Windows introuvable. Activez la localisation Windows ou saisissez les coordonnées GPS.',
        });
      }
    );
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
    if (isAllowedExternalUrl(url)) {
      shell.openExternal(url);
    } else {
      writeMainLog('WARN', 'Blocked untrusted external URL', String(url || ''));
    }
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, targetUrl) => {
    const startUrl = process.env.ELECTRON_START_URL;
    if (targetUrl.startsWith('file://')) return;
    if (startUrl && targetUrl.startsWith(startUrl)) return;
    event.preventDefault();
    writeMainLog('WARN', 'Blocked renderer navigation', String(targetUrl || ''));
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

    ipcMain.on('talentsphere:check-updates', () => {
      checkForDesktopUpdates(false);
    });
    ipcMain.handle('talentsphere:get-position', () => getWindowsNativePosition());

    buildAppMenu();
    createWindow();
    setTimeout(() => checkForDesktopUpdates(false), 4000);
    const updateTimer = setInterval(() => checkForDesktopUpdates(false), 30 * 60 * 1000);
    if (typeof updateTimer.unref === 'function') {
      updateTimer.unref();
    }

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
