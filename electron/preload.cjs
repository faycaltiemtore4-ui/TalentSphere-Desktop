const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('talentsphereDesktop', {
  isDesktop: true,
  platform: process.platform,
  versions: {
    electron: process.versions.electron,
    chrome: process.versions.chrome,
  },
  checkUpdates: () => ipcRenderer.send('talentsphere:check-updates'),
  getNativePosition: () => ipcRenderer.invoke('talentsphere:get-position'),
});
