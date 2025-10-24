const SftpClient = require('ssh2-sftp-client');
const { Client: FtpClient } = require('basic-ftp');
const SMB2 = require('@marsaud/smb2');
const path = require('path');

// ============================================
// CLASSE DE GESTION DES CONNEXIONS DISTANTES
// ============================================

class RemoteConnectionManager {
  constructor() {
    this.connections = new Map(); // Stocke les connexions actives
    this.activeConnection = null;
    this.connectionType = null;
  }

  // ============================================
  // CONNEXION SFTP (SSH)
  // ============================================

  async connectSFTP(config) {
    try {
      const sftp = new SftpClient();
      
      await sftp.connect({
        host: config.host,
        port: config.port || 22,
        username: config.username,
        password: config.password,
        privateKey: config.privateKey || undefined,
        passphrase: config.passphrase || undefined,
        readyTimeout: 20000,
        retries: 2
      });

      const connectionId = `sftp_${Date.now()}`;
      this.connections.set(connectionId, {
        client: sftp,
        type: 'sftp',
        config: config
      });

      this.activeConnection = connectionId;
      this.connectionType = 'sftp';

      return {
        success: true,
        connectionId: connectionId,
        message: 'Connexion SFTP établie'
      };
    } catch (error) {
      return {
        success: false,
        error: error.message
      };
    }
  }

  async listSFTP(dirPath) {
    try {
      const connection = this.connections.get(this.activeConnection);
      if (!connection || connection.type !== 'sftp') {
        throw new Error('Pas de connexion SFTP active');
      }

      const sftp = connection.client;
      const list = await sftp.list(dirPath || '/');

      const items = list.map(item => ({
        name: item.name,
        path: path.posix.join(dirPath || '/', item.name),
        isDirectory: item.type === 'd',
        size: item.size,
        modified: new Date(item.modifyTime).toISOString(),
        extension: path.extname(item.name).toLowerCase().replace('.', ''),
        rights: item.rights
      }));

      // Trier: dossiers d'abord, puis fichiers
      items.sort((a, b) => {
        if (a.isDirectory && !b.isDirectory) return -1;
        if (!a.isDirectory && b.isDirectory) return 1;
        return a.name.localeCompare(b.name);
      });

      return {
        success: true,
        items: items,
        path: dirPath || '/'
      };
    } catch (error) {
      return {
        success: false,
        error: error.message
      };
    }
  }

  async downloadSFTP(remotePath, localPath) {
    try {
      const connection = this.connections.get(this.activeConnection);
      if (!connection || connection.type !== 'sftp') {
        throw new Error('Pas de connexion SFTP active');
      }

      const sftp = connection.client;
      await sftp.get(remotePath, localPath);

      return {
        success: true,
        message: 'Fichier téléchargé'
      };
    } catch (error) {
      return {
        success: false,
        error: error.message
      };
    }
  }

  async uploadSFTP(localPath, remotePath) {
    try {
      const connection = this.connections.get(this.activeConnection);
      if (!connection || connection.type !== 'sftp') {
        throw new Error('Pas de connexion SFTP active');
      }

      const sftp = connection.client;
      await sftp.put(localPath, remotePath);

      return {
        success: true,
        message: 'Fichier uploadé'
      };
    } catch (error) {
      return {
        success: false,
        error: error.message
      };
    }
  }

  // ============================================
  // CONNEXION FTP/FTPS
  // ============================================

  async connectFTP(config) {
    try {
      const ftp = new FtpClient();
      ftp.ftp.verbose = false;

      await ftp.access({
        host: config.host,
        port: config.port || 21,
        user: config.username,
        password: config.password,
        secure: config.secure || false, // true pour FTPS
        secureOptions: config.secureOptions || {}
      });

      const connectionId = `ftp_${Date.now()}`;
      this.connections.set(connectionId, {
        client: ftp,
        type: 'ftp',
        config: config
      });

      this.activeConnection = connectionId;
      this.connectionType = 'ftp';

      return {
        success: true,
        connectionId: connectionId,
        message: 'Connexion FTP établie'
      };
    } catch (error) {
      return {
        success: false,
        error: error.message
      };
    }
  }

  async listFTP(dirPath) {
    try {
      const connection = this.connections.get(this.activeConnection);
      if (!connection || connection.type !== 'ftp') {
        throw new Error('Pas de connexion FTP active');
      }

      const ftp = connection.client;
      
      // Changer de répertoire si spécifié
      if (dirPath && dirPath !== '/') {
        await ftp.cd(dirPath);
      }

      const list = await ftp.list();

      const items = list.map(item => ({
        name: item.name,
        path: path.posix.join(dirPath || '/', item.name),
        isDirectory: item.type === 2, // 2 = directory in basic-ftp
        size: item.size,
        modified: item.modifiedAt ? item.modifiedAt.toISOString() : new Date().toISOString(),
        extension: path.extname(item.name).toLowerCase().replace('.', '')
      }));

      // Trier: dossiers d'abord, puis fichiers
      items.sort((a, b) => {
        if (a.isDirectory && !b.isDirectory) return -1;
        if (!a.isDirectory && b.isDirectory) return 1;
        return a.name.localeCompare(b.name);
      });

      return {
        success: true,
        items: items,
        path: dirPath || '/'
      };
    } catch (error) {
      return {
        success: false,
        error: error.message
      };
    }
  }

  async downloadFTP(remotePath, localPath) {
    try {
      const connection = this.connections.get(this.activeConnection);
      if (!connection || connection.type !== 'ftp') {
        throw new Error('Pas de connexion FTP active');
      }

      const ftp = connection.client;
      await ftp.downloadTo(localPath, remotePath);

      return {
        success: true,
        message: 'Fichier téléchargé'
      };
    } catch (error) {
      return {
        success: false,
        error: error.message
      };
    }
  }

  async uploadFTP(localPath, remotePath) {
    try {
      const connection = this.connections.get(this.activeConnection);
      if (!connection || connection.type !== 'ftp') {
        throw new Error('Pas de connexion FTP active');
      }

      const ftp = connection.client;
      await ftp.uploadFrom(localPath, remotePath);

      return {
        success: true,
        message: 'Fichier uploadé'
      };
    } catch (error) {
      return {
        success: false,
        error: error.message
      };
    }
  }

  // ============================================
  // CONNEXION SMB (Windows Share)
  // ============================================

  async connectSMB(config) {
    try {
      const smb2Client = new SMB2({
        share: config.share, // Format: \\192.168.1.1\SharedFolder
        domain: config.domain || 'WORKGROUP',
        username: config.username,
        password: config.password,
        port: config.port || 445,
        autoCloseTimeout: 0
      });

      const connectionId = `smb_${Date.now()}`;
      this.connections.set(connectionId, {
        client: smb2Client,
        type: 'smb',
        config: config
      });

      this.activeConnection = connectionId;
      this.connectionType = 'smb';

      // Test de connexion
      return new Promise((resolve, reject) => {
        smb2Client.readdir('/', (err, files) => {
          if (err) {
            resolve({
              success: false,
              error: err.message
            });
          } else {
            resolve({
              success: true,
              connectionId: connectionId,
              message: 'Connexion SMB établie'
            });
          }
        });
      });
    } catch (error) {
      return {
        success: false,
        error: error.message
      };
    }
  }

  async listSMB(dirPath) {
    try {
      const connection = this.connections.get(this.activeConnection);
      if (!connection || connection.type !== 'smb') {
        throw new Error('Pas de connexion SMB active');
      }

      const smb2Client = connection.client;
      const targetPath = dirPath || '/';

      return new Promise((resolve, reject) => {
        smb2Client.readdir(targetPath, (err, files) => {
          if (err) {
            resolve({
              success: false,
              error: err.message
            });
            return;
          }

          const items = files.map(file => ({
            name: file,
            path: path.posix.join(targetPath, file),
            isDirectory: true, // SMB2 ne donne pas le type directement
            size: 0,
            modified: new Date().toISOString(),
            extension: path.extname(file).toLowerCase().replace('.', '')
          }));

          // Obtenir les stats pour chaque fichier
          const promises = items.map(item => {
            return new Promise((resolveItem) => {
              smb2Client.stat(item.path, (err, stats) => {
                if (!err && stats) {
                  item.isDirectory = stats.isDirectory();
                  item.size = stats.size || 0;
                  item.modified = stats.mtime ? stats.mtime.toISOString() : item.modified;
                }
                resolveItem(item);
              });
            });
          });

          Promise.all(promises).then(itemsWithStats => {
            // Trier: dossiers d'abord, puis fichiers
            itemsWithStats.sort((a, b) => {
              if (a.isDirectory && !b.isDirectory) return -1;
              if (!a.isDirectory && b.isDirectory) return 1;
              return a.name.localeCompare(b.name);
            });

            resolve({
              success: true,
              items: itemsWithStats,
              path: targetPath
            });
          });
        });
      });
    } catch (error) {
      return {
        success: false,
        error: error.message
      };
    }
  }

  async downloadSMB(remotePath, localPath) {
    try {
      const connection = this.connections.get(this.activeConnection);
      if (!connection || connection.type !== 'smb') {
        throw new Error('Pas de connexion SMB active');
      }

      const smb2Client = connection.client;
      const fs = require('fs');

      return new Promise((resolve, reject) => {
        smb2Client.readFile(remotePath, (err, data) => {
          if (err) {
            resolve({
              success: false,
              error: err.message
            });
            return;
          }

          fs.writeFile(localPath, data, (writeErr) => {
            if (writeErr) {
              resolve({
                success: false,
                error: writeErr.message
              });
            } else {
              resolve({
                success: true,
                message: 'Fichier téléchargé'
              });
            }
          });
        });
      });
    } catch (error) {
      return {
        success: false,
        error: error.message
      };
    }
  }

  async uploadSMB(localPath, remotePath) {
    try {
      const connection = this.connections.get(this.activeConnection);
      if (!connection || connection.type !== 'smb') {
        throw new Error('Pas de connexion SMB active');
      }

      const smb2Client = connection.client;
      const fs = require('fs');

      return new Promise((resolve, reject) => {
        fs.readFile(localPath, (err, data) => {
          if (err) {
            resolve({
              success: false,
              error: err.message
            });
            return;
          }

          smb2Client.writeFile(remotePath, data, (writeErr) => {
            if (writeErr) {
              resolve({
                success: false,
                error: writeErr.message
              });
            } else {
              resolve({
                success: true,
                message: 'Fichier uploadé'
              });
            }
          });
        });
      });
    } catch (error) {
      return {
        success: false,
        error: error.message
      };
    }
  }

  // ============================================
  // MÉTHODES GÉNÉRIQUES
  // ============================================

  async listDirectory(dirPath) {
    switch (this.connectionType) {
      case 'sftp':
        return await this.listSFTP(dirPath);
      case 'ftp':
        return await this.listFTP(dirPath);
      case 'smb':
        return await this.listSMB(dirPath);
      default:
        return {
          success: false,
          error: 'Aucune connexion active'
        };
    }
  }

  async downloadFile(remotePath, localPath) {
    switch (this.connectionType) {
      case 'sftp':
        return await this.downloadSFTP(remotePath, localPath);
      case 'ftp':
        return await this.downloadFTP(remotePath, localPath);
      case 'smb':
        return await this.downloadSMB(remotePath, localPath);
      default:
        return {
          success: false,
          error: 'Aucune connexion active'
        };
    }
  }

  async uploadFile(localPath, remotePath) {
    switch (this.connectionType) {
      case 'sftp':
        return await this.uploadSFTP(localPath, remotePath);
      case 'ftp':
        return await this.uploadFTP(localPath, remotePath);
      case 'smb':
        return await this.uploadSMB(localPath, remotePath);
      default:
        return {
          success: false,
          error: 'Aucune connexion active'
        };
    }
  }

  async disconnect() {
    try {
      if (!this.activeConnection) {
        return { success: true };
      }

      const connection = this.connections.get(this.activeConnection);
      if (!connection) {
        return { success: true };
      }

      switch (connection.type) {
        case 'sftp':
          await connection.client.end();
          break;
        case 'ftp':
          connection.client.close();
          break;
        case 'smb':
          connection.client.close();
          break;
      }

      this.connections.delete(this.activeConnection);
      this.activeConnection = null;
      this.connectionType = null;

      return {
        success: true,
        message: 'Déconnexion réussie'
      };
    } catch (error) {
      return {
        success: false,
        error: error.message
      };
    }
  }

  isConnected() {
    return this.activeConnection !== null;
  }

  getConnectionType() {
    return this.connectionType;
  }

  getConnectionInfo() {
    if (!this.activeConnection) return null;
    
    const connection = this.connections.get(this.activeConnection);
    if (!connection) return null;

    return {
      type: connection.type,
      config: {
        host: connection.config.host,
        port: connection.config.port,
        username: connection.config.username,
        share: connection.config.share
      }
    };
  }
}

module.exports = RemoteConnectionManager;

