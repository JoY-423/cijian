const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('linguaShelf', {
  readEntries: () => ipcRenderer.invoke('entries:read'),
  saveEntry: (entry) => ipcRenderer.invoke('entries:save', entry),
  deleteEntry: (id) => ipcRenderer.invoke('entries:delete', id),
  translate: (payload) => ipcRenderer.invoke('translate', payload),
  openPrivacyInfo: () => ipcRenderer.invoke('open:privacy'),
  getAlwaysOnTop: () => ipcRenderer.invoke('window:get-always-on-top'),
  toggleAlwaysOnTop: () => ipcRenderer.invoke('window:toggle-always-on-top')
});
