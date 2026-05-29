const { contextBridge, ipcRenderer } = require('electron');

function on(channel, callback) {
  const listener = (_event, payload) => callback(payload);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

contextBridge.exposeInMainWorld('xpc', {
  getAppVersion: () => ipcRenderer.invoke('app:version'),
  navigate: (url) => ipcRenderer.invoke('browser:navigate', url),
  goBack: () => ipcRenderer.invoke('browser:back'),
  getCurrentUrl: () => ipcRenderer.invoke('browser:current-url'),
  getNavigationState: () => ipcRenderer.invoke('browser:navigation-state'),
  listCandidates: () => ipcRenderer.invoke('capture:list'),
  clearCandidates: () => ipcRenderer.invoke('capture:clear'),
  chooseOutputDir: () => ipcRenderer.invoke('dialog:chooseOutputDir'),
  startDownload: (candidateId, outputDir) => ipcRenderer.invoke('download:start', { candidateId, outputDir }),
  onCandidatesUpdated: (callback) => on('capture:updated', callback),
  onBrowserNavigated: (callback) => on('browser:navigated', callback),
  onNavigationStateChanged: (callback) => on('browser:navigation-state', callback),
  onDownloadProgress: (callback) => on('download:progress', callback),
  onDownloadDone: (callback) => on('download:done', callback),
  onDownloadError: (callback) => on('download:error', callback)
});
