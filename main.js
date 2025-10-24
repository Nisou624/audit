const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const path = require('path');
const fs = require('fs').promises;
const fsSync = require('fs');
const chokidar = require('chokidar');
const RemoteConnectionManager = require('./remote-connections');

let mainWindow;
let fileWatcher = null;
let remoteManager = new RemoteConnectionManager();

// Créer la fenêtre principale
function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 800,
    minHeight: 600,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      enableRemoteModule: false
    },
    frame: true,
    backgroundColor: '#1a1a2e',
    titleBarStyle: 'default',
    icon: path.join(__dirname, 'assets/icon.png')
  });

  mainWindow.loadFile('index.html');

  if (process.argv.includes('--dev')) {
    mainWindow.webContents.openDevTools();
  }

  mainWindow.on('closed', () => {
    if (fileWatcher) {
      fileWatcher.close();
    }
    remoteManager.disconnect();
    mainWindow = null;
  });
}

app.whenReady().then(() => {
  createWindow();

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

// ============================================
// IPC HANDLERS - LOCAL FILE SYSTEM
// ============================================

ipcMain.handle('read-directory', async (event, dirPath) => {
  try {
    const stats = await fs.stat(dirPath);
    if (!stats.isDirectory()) {
      throw new Error('Le chemin spécifié n\'est pas un dossier');
    }

    const items = await fs.readdir(dirPath);
    const itemsWithDetails = [];

    for (const item of items) {
      const itemPath = path.join(dirPath, item);
      try {
        const itemStats = await fs.stat(itemPath);
        
        itemsWithDetails.push({
          name: item,
          path: itemPath,
          isDirectory: itemStats.isDirectory(),
          size: itemStats.size,
          modified: itemStats.mtime.toISOString(),
          extension: path.extname(item).toLowerCase().replace('.', '')
        });
      } catch (err) {
        console.error(`Erreur lecture ${item}:`, err.message);
      }
    }

    itemsWithDetails.sort((a, b) => {
      if (a.isDirectory && !b.isDirectory) return -1;
      if (!a.isDirectory && b.isDirectory) return 1;
      return a.name.localeCompare(b.name);
    });

    return {
      success: true,
      items: itemsWithDetails,
      path: dirPath
    };
  } catch (error) {
    return {
      success: false,
      error: error.message
    };
  }
});

ipcMain.handle('open-file', async (event, filePath) => {
  try {
    await shell.openPath(filePath);
    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error.message
    };
  }
});

ipcMain.handle('open-folder-external', async (event, folderPath) => {
  try {
    await shell.openPath(folderPath);
    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error.message
    };
  }
});

ipcMain.handle('select-directory', async (event) => {
  try {
    const result = await dialog.showOpenDialog(mainWindow, {
      properties: ['openDirectory'],
      title: 'Sélectionner un dossier'
    });

    if (result.canceled) {
      return { success: false, canceled: true };
    }

    return {
      success: true,
      path: result.filePaths[0]
    };
  } catch (error) {
    return {
      success: false,
      error: error.message
    };
  }
});

ipcMain.handle('verify-path', async (event, dirPath) => {
  try {
    const stats = await fs.stat(dirPath);
    return {
      success: true,
      isDirectory: stats.isDirectory(),
      exists: true
    };
  } catch (error) {
    return {
      success: false,
      exists: false,
      error: error.message
    };
  }
});

ipcMain.handle('start-watching', async (event, dirPath) => {
  try {
    if (fileWatcher) {
      await fileWatcher.close();
      fileWatcher = null;
    }

    fileWatcher = chokidar.watch(dirPath, {
      persistent: true,
      ignoreInitial: true,
      depth: 0,
      awaitWriteFinish: {
        stabilityThreshold: 300,
        pollInterval: 100
      }
    });

    fileWatcher
      .on('add', (filePath) => {
        mainWindow?.webContents.send('file-added', {
          path: filePath,
          name: path.basename(filePath),
          type: 'file'
        });
      })
      .on('addDir', (dirPath) => {
        mainWindow?.webContents.send('file-added', {
          path: dirPath,
          name: path.basename(dirPath),
          type: 'directory'
        });
      })
      .on('unlink', (filePath) => {
        mainWindow?.webContents.send('file-removed', {
          path: filePath,
          name: path.basename(filePath),
          type: 'file'
        });
      })
      .on('unlinkDir', (dirPath) => {
        mainWindow?.webContents.send('file-removed', {
          path: dirPath,
          name: path.basename(dirPath),
          type: 'directory'
        });
      })
      .on('change', (filePath) => {
        mainWindow?.webContents.send('file-changed', {
          path: filePath,
          name: path.basename(filePath)
        });
      })
      .on('error', (error) => {
        console.error('Erreur watcher:', error);
      });

    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error.message
    };
  }
});

ipcMain.handle('stop-watching', async (event) => {
  try {
    if (fileWatcher) {
      await fileWatcher.close();
      fileWatcher = null;
    }
    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error.message
    };
  }
});

ipcMain.handle('get-home-directory', async (event) => {
  try {
    const homeDir = app.getPath('home');
    return {
      success: true,
      path: homeDir
    };
  } catch (error) {
    return {
      success: false,
      error: error.message
    };
  }
});

ipcMain.handle('get-common-directories', async (event) => {
  try {
    return {
      success: true,
      directories: {
        home: app.getPath('home'),
        documents: app.getPath('documents'),
        downloads: app.getPath('downloads'),
        desktop: app.getPath('desktop'),
        pictures: app.getPath('pictures'),
        music: app.getPath('music'),
        videos: app.getPath('videos')
      }
    };
  } catch (error) {
    return {
      success: false,
      error: error.message
    };
  }
});

// ============================================
// IPC HANDLERS - CONNEXIONS DISTANTES
// ============================================

ipcMain.handle('connect-remote', async (event, protocol, config) => {
  try {
    let result;
    
    switch (protocol) {
      case 'sftp':
        result = await remoteManager.connectSFTP(config);
        break;
      case 'ftp':
        result = await remoteManager.connectFTP(config);
        break;
      case 'smb':
        result = await remoteManager.connectSMB(config);
        break;
      default:
        return {
          success: false,
          error: 'Protocole non supporté'
        };
    }

    return result;
  } catch (error) {
    return {
      success: false,
      error: error.message
    };
  }
});

ipcMain.handle('disconnect-remote', async (event) => {
  return await remoteManager.disconnect();
});

ipcMain.handle('read-remote-directory', async (event, dirPath) => {
  return await remoteManager.listDirectory(dirPath);
});

ipcMain.handle('download-remote-file', async (event, remotePath) => {
  try {
    // Demander où sauvegarder le fichier
    const result = await dialog.showSaveDialog(mainWindow, {
      title: 'Sauvegarder le fichier',
      defaultPath: path.basename(remotePath)
    });

    if (result.canceled) {
      return { success: false, canceled: true };
    }

    return await remoteManager.downloadFile(remotePath, result.filePath);
  } catch (error) {
    return {
      success: false,
      error: error.message
    };
  }
});

ipcMain.handle('upload-remote-file', async (event, remotePath) => {
  try {
    // Sélectionner le fichier à uploader
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Sélectionner un fichier',
      properties: ['openFile']
    });

    if (result.canceled) {
      return { success: false, canceled: true };
    }

    const localPath = result.filePaths[0];
    const fileName = path.basename(localPath);
    const fullRemotePath = path.posix.join(remotePath, fileName);

    return await remoteManager.uploadFile(localPath, fullRemotePath);
  } catch (error) {
    return {
      success: false,
      error: error.message
    };
  }
});

ipcMain.handle('is-remote-connected', async (event) => {
  return {
    connected: remoteManager.isConnected(),
    type: remoteManager.getConnectionType(),
    info: remoteManager.getConnectionInfo()
  };
});

ipcMain.handle('select-file', async (event) => {
  try {
    const result = await dialog.showOpenDialog(mainWindow, {
      properties: ['openFile'],
      title: 'Sélectionner un fichier'
    });

    if (result.canceled) {
      return { success: false, canceled: true };
    }

    return {
      success: true,
      path: result.filePaths[0]
    };
  } catch (error) {
    return {
      success: false,
      error: error.message
    };
  }
});

