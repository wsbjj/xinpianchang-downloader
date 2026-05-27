const { contextBridge, ipcRenderer } = require('electron');

function on(channel, callback) {
  const listener = (_event, payload) => callback(payload);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

contextBridge.exposeInMainWorld('xpc', {
  navigate: (url) => ipcRenderer.invoke('browser:navigate', url),
  getCurrentUrl: () => ipcRenderer.invoke('browser:current-url'),
  listCandidates: () => ipcRenderer.invoke('capture:list'),
  clearCandidates: () => ipcRenderer.invoke('capture:clear'),
  chooseOutputDir: () => ipcRenderer.invoke('dialog:chooseOutputDir'),
  startDownload: (candidateId, outputDir) => ipcRenderer.invoke('download:start', { candidateId, outputDir }),
  onCandidatesUpdated: (callback) => on('capture:updated', callback),
  onBrowserNavigated: (callback) => on('browser:navigated', callback),
  onDownloadProgress: (callback) => on('download:progress', callback),
  onDownloadDone: (callback) => on('download:done', callback),
  onDownloadError: (callback) => on('download:error', callback)
});
