const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  // ===== APIs LOCAL =====
  readDirectory: (dirPath) => ipcRenderer.invoke('read-directory', dirPath),
  openFile: (filePath) => ipcRenderer.invoke('open-file', filePath),
  openFolderExternal: (folderPath) => ipcRenderer.invoke('open-folder-external', folderPath),
  selectDirectory: () => ipcRenderer.invoke('select-directory'),
  selectFile: () => ipcRenderer.invoke('select-file'),
  verifyPath: (dirPath) => ipcRenderer.invoke('verify-path', dirPath),
  startWatching: (dirPath) => ipcRenderer.invoke('start-watching', dirPath),
  stopWatching: () => ipcRenderer.invoke('stop-watching'),
  getHomeDirectory: () => ipcRenderer.invoke('get-home-directory'),
  getCommonDirectories: () => ipcRenderer.invoke('get-common-directories'),
  
  // ===== APIs DISTANT =====
  connectRemote: (protocol, config) => ipcRenderer.invoke('connect-remote', protocol, config),
  disconnectRemote: () => ipcRenderer.invoke('disconnect-remote'),
  readRemoteDirectory: (dirPath) => ipcRenderer.invoke('read-remote-directory', dirPath),
  downloadRemoteFile: (remotePath) => ipcRenderer.invoke('download-remote-file', remotePath),
  uploadRemoteFile: (remotePath) => ipcRenderer.invoke('upload-remote-file', remotePath),
  isRemoteConnected: () => ipcRenderer.invoke('is-remote-connected'),
  
  // ===== ÉVÉNEMENTS =====
  onFileAdded: (callback) => {
    ipcRenderer.on('file-added', (event, data) => callback(data));
  },
  onFileRemoved: (callback) => {
    ipcRenderer.on('file-removed', (event, data) => callback(data));
  },
  onFileChanged: (callback) => {
    ipcRenderer.on('file-changed', (event, data) => callback(data));
  },
  removeFileListeners: () => {
    ipcRenderer.removeAllListeners('file-added');
    ipcRenderer.removeAllListeners('file-removed');
    ipcRenderer.removeAllListeners('file-changed');
  }
});

