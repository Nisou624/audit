// ================================================
// ÉTAT DE L'APPLICATION
// ================================================

let appState = {
  currentPath: '',
  rootPath: '',
  pathHistory: [],
  files: [],
  isWatching: false,
  lastUpdate: null,
  isRemote: false,
  remoteProtocol: null,
  remoteConfig: null
};

// ================================================
// ÉLÉMENTS DOM
// ================================================

const elements = {
  // Navigation
  currentPath: document.getElementById('currentPath'),
  btnParent: document.getElementById('btnParent'),
  btnHome: document.getElementById('btnHome'),
  btnRefresh: document.getElementById('btnRefresh'),
  btnOpenExternal: document.getElementById('btnOpenExternal'),
  btnUpload: document.getElementById('btnUpload'),
  
  // Contenu
  fileList: document.getElementById('fileList'),
  itemCount: document.getElementById('itemCount'),
  loadingSpinner: document.getElementById('loadingSpinner'),
  emptyState: document.getElementById('emptyState'),
  errorState: document.getElementById('errorState'),
  errorMessage: document.getElementById('errorMessage'),
  
  // Sync indicator
  syncIndicator: document.getElementById('syncIndicator'),
  lastUpdateTime: document.getElementById('lastUpdateTime'),
  
  // Connection indicator
  connectionIndicator: document.getElementById('connectionIndicator'),
  connectionType: document.getElementById('connectionType'),
  connectionHost: document.getElementById('connectionHost'),
  btnDisconnect: document.getElementById('btnDisconnect'),
  
  // Modal connexion
  btnConnect: document.getElementById('btnConnect'),
  modalConnect: document.getElementById('modalConnect'),
  btnCloseConnect: document.getElementById('btnCloseConnect'),
  btnCancelConnect: document.getElementById('btnCancelConnect'),
  btnDoConnect: document.getElementById('btnDoConnect'),
  
  // Modal paramètres
  btnSettings: document.getElementById('btnSettings'),
  modalSettings: document.getElementById('modalSettings'),
  btnCloseModal: document.getElementById('btnCloseModal'),
  btnCancel: document.getElementById('btnCancel'),
  btnSave: document.getElementById('btnSave'),
  inputRootPath: document.getElementById('inputRootPath'),
  btnBrowse: document.getElementById('btnBrowse'),
  shortcuts: document.getElementById('shortcuts'),
  checkAutoRefresh: document.getElementById('checkAutoRefresh'),
  
  // Notification
  notification: document.getElementById('notification'),
  notificationIcon: document.getElementById('notificationIcon'),
  notificationText: document.getElementById('notificationText')
};

// ================================================
// INITIALISATION
// ================================================

async function init() {
  console.log('🚀 Initialisation de l\'application...');
  
  // Charger la configuration sauvegardée
  loadConfig();
  
  // Obtenir les dossiers communs pour les raccourcis
  await loadShortcuts();
  
  // Vérifier si une connexion distante est active
  await checkRemoteConnection();
  
  // Définir le chemin initial
  if (!appState.rootPath && !appState.isRemote) {
    const result = await window.electronAPI.getHomeDirectory();
    if (result.success) {
      appState.rootPath = result.path;
      appState.currentPath = result.path;
    }
  }
  
  // Charger le contenu initial
  if (appState.isRemote) {
    await loadRemoteDirectory(appState.currentPath);
  } else {
    await loadDirectory(appState.currentPath);
  }
  
  // Démarrer la surveillance si activée (uniquement pour local)
  if (appState.isWatching && !appState.isRemote) {
    await startWatching();
  }
  
  // Attacher les event listeners
  attachEventListeners();
  
  // Mettre à jour le timestamp
  updateTimestamp();
  
  showNotification('✅', 'Application prête!');
  console.log('✅ Application initialisée');
}

// ================================================
// CONFIGURATION
// ================================================

function loadConfig() {
  const config = localStorage.getItem('fileExplorerConfig');
  if (config) {
    try {
      const parsed = JSON.parse(config);
      appState.rootPath = parsed.rootPath || '';
      appState.currentPath = parsed.rootPath || '';
      appState.isWatching = parsed.autoRefresh !== false;
      
      elements.inputRootPath.value = appState.rootPath;
      elements.checkAutoRefresh.checked = appState.isWatching;
    } catch (err) {
      console.error('Erreur chargement config:', err);
    }
  }
}

function saveConfig() {
  const config = {
    rootPath: appState.rootPath,
    autoRefresh: appState.isWatching
  };
  localStorage.setItem('fileExplorerConfig', JSON.stringify(config));
}

// ================================================
// VÉRIFICATION CONNEXION DISTANTE
// ================================================

async function checkRemoteConnection() {
  const result = await window.electronAPI.isRemoteConnected();
  if (result.connected) {
    appState.isRemote = true;
    appState.remoteProtocol = result.type;
    appState.currentPath = '/';
    
    // Afficher l'indicateur de connexion
    showConnectionIndicator(result.type, result.info);
    
    // Masquer le bouton "Ouvrir" et afficher "Upload"
    elements.btnOpenExternal.style.display = 'none';
    elements.btnUpload.style.display = 'flex';
  }
}

function showConnectionIndicator(type, info) {
  elements.connectionIndicator.style.display = 'flex';
  elements.connectionType.textContent = type.toUpperCase();
  
  if (info && info.config) {
    if (type === 'smb') {
      elements.connectionHost.textContent = info.config.share;
    } else {
      elements.connectionHost.textContent = `${info.config.username}@${info.config.host}:${info.config.port}`;
    }
  }
}

function hideConnectionIndicator() {
  elements.connectionIndicator.style.display = 'none';
}

// ================================================
// CHARGEMENT DES RACCOURCIS
// ================================================

async function loadShortcuts() {
  const result = await window.electronAPI.getCommonDirectories();
  if (result.success) {
    const dirs = result.directories;
    const shortcuts = [
      { icon: '🏠', label: 'Accueil', path: dirs.home },
      { icon: '📄', label: 'Documents', path: dirs.documents },
      { icon: '⬇️', label: 'Téléchargements', path: dirs.downloads },
      { icon: '🖥️', label: 'Bureau', path: dirs.desktop },
      { icon: '🖼️', label: 'Images', path: dirs.pictures },
      { icon: '🎵', label: 'Musique', path: dirs.music },
      { icon: '🎬', label: 'Vidéos', path: dirs.videos }
    ];
    
    elements.shortcuts.innerHTML = '';
    shortcuts.forEach(shortcut => {
      const btn = document.createElement('button');
      btn.className = 'shortcut-btn';
      btn.innerHTML = `<span>${shortcut.icon}</span><span>${shortcut.label}</span>`;
      btn.onclick = () => {
        elements.inputRootPath.value = shortcut.path;
      };
      elements.shortcuts.appendChild(btn);
    });
  }
}

// ================================================
// CHARGEMENT DU DOSSIER LOCAL
// ================================================

async function loadDirectory(dirPath) {
  console.log('📂 Chargement du dossier local:', dirPath);
  
  showLoading();
  
  try {
    const result = await window.electronAPI.readDirectory(dirPath);
    
    if (!result.success) {
      showError(result.error);
      return;
    }
    
    appState.currentPath = result.path;
    appState.files = result.items;
    
    displayFiles(result.items, false);
    updateUI();
    
    if (appState.isWatching) {
      await restartWatching();
    }
    
    updateTimestamp();
    
  } catch (error) {
    console.error('Erreur chargement:', error);
    showError('Impossible de charger le dossier');
  }
}

// ================================================
// CHARGEMENT DU DOSSIER DISTANT
// ================================================

async function loadRemoteDirectory(dirPath) {
  console.log('🌐 Chargement du dossier distant:', dirPath);
  
  showLoading();
  
  try {
    const result = await window.electronAPI.readRemoteDirectory(dirPath);
    
    if (!result.success) {
      showError(result.error);
      return;
    }
    
    appState.currentPath = result.path;
    appState.files = result.items;
    
    displayFiles(result.items, true);
    updateUI();
    updateTimestamp();
    
  } catch (error) {
    console.error('Erreur chargement distant:', error);
    showError('Impossible de charger le dossier distant');
  }
}

// ================================================
// AFFICHAGE DES FICHIERS
// ================================================

function displayFiles(items, isRemote) {
  hideLoading();
  
  if (items.length === 0) {
    elements.emptyState.style.display = 'flex';
    elements.fileList.innerHTML = '';
    elements.fileList.appendChild(elements.emptyState);
    return;
  }
  
  elements.emptyState.style.display = 'none';
  elements.fileList.innerHTML = '';
  
  items.forEach((item, index) => {
    const fileItem = createFileItem(item, index, isRemote);
    elements.fileList.appendChild(fileItem);
  });
}

function createFileItem(item, index, isRemote) {
  const div = document.createElement('div');
  div.className = 'file-item';
  div.style.animationDelay = `${index * 0.03}s`;
  
  const icon = getFileIcon(item);
  const size = item.isDirectory ? '--' : formatFileSize(item.size);
  const date = formatDate(item.modified);
  
  div.innerHTML = `
    <div class="file-icon">${icon}</div>
    <div class="file-info">
      <div class="file-name">${escapeHtml(item.name)}</div>
      <div class="file-details">
        <span class="file-size">📊 ${size}</span>
        <span class="file-date">📅 ${date}</span>
      </div>
    </div>
    ${isRemote && !item.isDirectory ? '<button class="file-download-btn">⬇️ Télécharger</button>' : ''}
  `;
  
  // Event click principal
  div.onclick = (e) => {
    if (!e.target.classList.contains('file-download-btn')) {
      handleFileClick(item, isRemote);
    }
  };
  
  // Event pour le bouton download
  if (isRemote && !item.isDirectory) {
    const downloadBtn = div.querySelector('.file-download-btn');
    downloadBtn.onclick = async (e) => {
      e.stopPropagation();
      await downloadRemoteFile(item);
    };
  }
  
  return div;
}

// ================================================
// GESTION DES CLICS
// ================================================

async function handleFileClick(item, isRemote) {
  if (item.isDirectory) {
    // Naviguer dans le dossier
    if (isRemote) {
      await loadRemoteDirectory(item.path);
    } else {
      await loadDirectory(item.path);
    }
  } else {
    if (isRemote) {
      // Pour distant: proposer le téléchargement
      await downloadRemoteFile(item);
    } else {
      // Pour local: ouvrir le fichier
      showNotification('📂', `Ouverture de ${item.name}...`);
      const result = await window.electronAPI.openFile(item.path);
      if (!result.success) {
        showNotification('❌', `Erreur: ${result.error}`, 'error');
      }
    }
  }
}

async function downloadRemoteFile(item) {
  showNotification('⬇️', `Téléchargement de ${item.name}...`);
  const result = await window.electronAPI.downloadRemoteFile(item.path);
  
  if (result.success) {
    showNotification('✅', `${item.name} téléchargé avec succès`);
  } else if (!result.canceled) {
    showNotification('❌', `Erreur: ${result.error}`, 'error');
  }
}

async function uploadRemoteFile() {
  showNotification('⬆️', 'Sélection du fichier à uploader...');
  const result = await window.electronAPI.uploadRemoteFile(appState.currentPath);
  
  if (result.success) {
    showNotification('✅', 'Fichier uploadé avec succès');
    await refresh();
  } else if (!result.canceled) {
    showNotification('❌', `Erreur: ${result.error}`, 'error');
  }
}

// ================================================
// NAVIGATION
// ================================================

async function goToParent() {
  const pathParts = appState.currentPath.split(/[/\\]/).filter(p => p);
  if (pathParts.length > 1 || (pathParts.length === 1 && appState.isRemote)) {
    pathParts.pop();
    const parentPath = pathParts.length > 0 ? '/' + pathParts.join('/') : '/';
    
    if (appState.isRemote) {
      await loadRemoteDirectory(parentPath);
    } else {
      await loadDirectory(parentPath);
    }
  } else {
    showNotification('ℹ️', 'Déjà à la racine');
  }
}

async function goToRoot() {
  if (appState.isRemote) {
    await loadRemoteDirectory('/');
  } else if (appState.rootPath) {
    await loadDirectory(appState.rootPath);
  }
}

async function refresh() {
  if (appState.isRemote) {
    await loadRemoteDirectory(appState.currentPath);
  } else {
    await loadDirectory(appState.currentPath);
  }
  showNotification('🔄', 'Contenu actualisé');
}

async function openInExternalExplorer() {
  if (appState.isRemote) {
    showNotification('ℹ️', 'Non disponible pour connexion distante');
    return;
  }
  
  const result = await window.electronAPI.openFolderExternal(appState.currentPath);
  if (result.success) {
    showNotification('✅', 'Dossier ouvert dans l\'explorateur');
  } else {
    showNotification('❌', 'Erreur lors de l\'ouverture', 'error');
  }
}

// ================================================
// SURVEILLANCE TEMPS RÉEL (LOCAL UNIQUEMENT)
// ================================================

async function startWatching() {
  if (!appState.currentPath || appState.isRemote) return;
  
  console.log('👁️ Démarrage surveillance:', appState.currentPath);
  
  const result = await window.electronAPI.startWatching(appState.currentPath);
  if (result.success) {
    appState.isWatching = true;
    
    window.electronAPI.onFileAdded((data) => {
      console.log('✅ Fichier ajouté:', data.name);
      showNotification('➕', `Ajouté: ${data.name}`);
      refresh();
    });
    
    window.electronAPI.onFileRemoved((data) => {
      console.log('❌ Fichier supprimé:', data.name);
      showNotification('➖', `Supprimé: ${data.name}`);
      refresh();
    });
    
    window.electronAPI.onFileChanged((data) => {
      console.log('🔄 Fichier modifié:', data.name);
      showNotification('✏️', `Modifié: ${data.name}`);
      refresh();
    });
  }
}

async function stopWatching() {
  console.log('🛑 Arrêt surveillance');
  await window.electronAPI.stopWatching();
  window.electronAPI.removeFileListeners();
  appState.isWatching = false;
}

async function restartWatching() {
  await stopWatching();
  await startWatching();
}

// ================================================
// MODAL CONNEXION DISTANTE
// ================================================

function openConnectModal() {
  elements.modalConnect.classList.add('active');
  initProtocolTabs();
}

function closeConnectModal() {
  elements.modalConnect.classList.remove('active');
}

function initProtocolTabs() {
  const tabs = document.querySelectorAll('.protocol-tab');
  const forms = {
    'sftp': document.getElementById('form-sftp'),
    'ftp': document.getElementById('form-ftp'),
    'smb': document.getElementById('form-smb')
  };
  
  tabs.forEach(tab => {
    tab.addEventListener('click', () => {
      // Retirer active de tous les tabs
      tabs.forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      
      // Masquer tous les formulaires
      Object.values(forms).forEach(form => form.style.display = 'none');
      
      // Afficher le formulaire sélectionné
      const protocol = tab.dataset.protocol;
      forms[protocol].style.display = 'block';
    });
  });
  
  // Gestion de la checkbox "Utiliser clé privée" pour SFTP
  const sftpUseKey = document.getElementById('sftp-use-key');
  const sftpPassword = document.getElementById('sftp-password').parentElement;
  const sftpKeyGroup = document.getElementById('sftp-key-group');
  const sftpPassphraseGroup = document.getElementById('sftp-passphrase-group');
  
  sftpUseKey.addEventListener('change', (e) => {
    if (e.target.checked) {
      sftpPassword.style.display = 'none';
      sftpKeyGroup.style.display = 'flex';
      sftpPassphraseGroup.style.display = 'flex';
    } else {
      sftpPassword.style.display = 'flex';
      sftpKeyGroup.style.display = 'none';
      sftpPassphraseGroup.style.display = 'none';
    }
  });
  
  // Bouton parcourir clé privée
  document.getElementById('btnBrowseKey').addEventListener('click', async () => {
    const result = await window.electronAPI.selectFile();
    if (result.success) {
      document.getElementById('sftp-privatekey').value = result.path;
    }
  });
}

async function doConnect() {
  const activeTab = document.querySelector('.protocol-tab.active');
  const protocol = activeTab.dataset.protocol;
  
  let config = {};
  
  // Collecter les données selon le protocole
  if (protocol === 'sftp') {
    const useKey = document.getElementById('sftp-use-key').checked;
    
    config = {
      host: document.getElementById('sftp-host').value.trim(),
      port: parseInt(document.getElementById('sftp-port').value) || 22,
      username: document.getElementById('sftp-username').value.trim(),
      startPath: document.getElementById('sftp-startpath').value.trim() || '/'
    };
    
    if (useKey) {
      config.privateKey = document.getElementById('sftp-privatekey').value.trim();
      config.passphrase = document.getElementById('sftp-passphrase').value || undefined;
      
      if (!config.privateKey) {
        showNotification('⚠️', 'Veuillez spécifier le chemin de la clé privée', 'warning');
        return;
      }
      
      // Lire le contenu de la clé privée
      try {
        const fs = require('fs');
        config.privateKey = fs.readFileSync(config.privateKey, 'utf8');
      } catch (err) {
        showNotification('❌', 'Impossible de lire la clé privée', 'error');
        return;
      }
    } else {
      config.password = document.getElementById('sftp-password').value;
      
      if (!config.password) {
        showNotification('⚠️', 'Veuillez entrer un mot de passe', 'warning');
        return;
      }
    }
    
    if (!config.host || !config.username) {
      showNotification('⚠️', 'Veuillez remplir tous les champs requis', 'warning');
      return;
    }
  }
  else if (protocol === 'ftp') {
    config = {
      host: document.getElementById('ftp-host').value.trim(),
      port: parseInt(document.getElementById('ftp-port').value) || 21,
      username: document.getElementById('ftp-username').value.trim(),
      password: document.getElementById('ftp-password').value,
      secure: document.getElementById('ftp-secure').checked,
      startPath: document.getElementById('ftp-startpath').value.trim() || '/'
    };
    
    if (!config.host || !config.username || !config.password) {
      showNotification('⚠️', 'Veuillez remplir tous les champs requis', 'warning');
      return;
    }
  }
  else if (protocol === 'smb') {
    config = {
      share: document.getElementById('smb-share').value.trim(),
      username: document.getElementById('smb-username').value.trim(),
      password: document.getElementById('smb-password').value,
      domain: document.getElementById('smb-domain').value.trim() || 'WORKGROUP',
      port: parseInt(document.getElementById('smb-port').value) || 445,
      startPath: document.getElementById('smb-startpath').value.trim() || '/'
    };
    
    if (!config.share || !config.username || !config.password) {
      showNotification('⚠️', 'Veuillez remplir tous les champs requis', 'warning');
      return;
    }
  }
  
  // Afficher le spinner
  const btnText = elements.btnDoConnect.querySelector('.btn-text-connect');
  const btnSpinner = elements.btnDoConnect.querySelector('.btn-spinner');
  btnText.style.display = 'none';
  btnSpinner.style.display = 'block';
  elements.btnDoConnect.disabled = true;
  
  try {
    showNotification('🔗', `Connexion à ${protocol.toUpperCase()}...`);
    
    const result = await window.electronAPI.connectRemote(protocol, config);
    
    if (result.success) {
      appState.isRemote = true;
      appState.remoteProtocol = protocol;
      appState.remoteConfig = config;
      appState.currentPath = config.startPath;
      
      // Arrêter la surveillance locale si active
      if (appState.isWatching) {
        await stopWatching();
      }
      
      showConnectionIndicator(protocol, { config });
      closeConnectModal();
      
      // Charger le contenu distant
      await loadRemoteDirectory(config.startPath);
      
      // Ajuster l'interface
      elements.btnOpenExternal.style.display = 'none';
      elements.btnUpload.style.display = 'flex';
      
      showNotification('✅', 'Connexion établie avec succès!');
    } else {
      showNotification('❌', `Erreur de connexion: ${result.error}`, 'error');
    }
  } catch (error) {
    showNotification('❌', `Erreur: ${error.message}`, 'error');
  } finally {
    btnText.style.display = 'inline';
    btnSpinner.style.display = 'none';
    elements.btnDoConnect.disabled = false;
  }
}

async function disconnectRemote() {
  showNotification('🔌', 'Déconnexion...');
  
  const result = await window.electronAPI.disconnectRemote();
  
  if (result.success) {
    appState.isRemote = false;
    appState.remoteProtocol = null;
    appState.remoteConfig = null;
    
    hideConnectionIndicator();
    
    // Réajuster l'interface
    elements.btnOpenExternal.style.display = 'flex';
    elements.btnUpload.style.display = 'none';
    
    // Retourner au chemin local
    if (appState.rootPath) {
      await loadDirectory(appState.rootPath);
    }
    
    showNotification('✅', 'Déconnexion réussie');
  } else {
    showNotification('❌', 'Erreur lors de la déconnexion', 'error');
  }
}

// ================================================
// MODAL PARAMÈTRES
// ================================================

function openSettings() {
  elements.modalSettings.classList.add('active');
  elements.inputRootPath.value = appState.rootPath;
  elements.checkAutoRefresh.checked = appState.isWatching;
}

function closeSettings() {
  elements.modalSettings.classList.remove('active');
}

async function saveSettings() {
  const newRootPath = elements.inputRootPath.value.trim();
  const autoRefresh = elements.checkAutoRefresh.checked;
  
  if (!newRootPath) {
    showNotification('⚠️', 'Veuillez entrer un chemin valide', 'warning');
    return;
  }
  
  const verifyResult = await window.electronAPI.verifyPath(newRootPath);
  if (!verifyResult.success || !verifyResult.exists) {
    showNotification('❌', 'Ce chemin n\'existe pas', 'error');
    return;
  }
  
  if (!verifyResult.isDirectory) {
    showNotification('❌', 'Ce chemin n\'est pas un dossier', 'error');
    return;
  }
  
  appState.rootPath = newRootPath;
  appState.isWatching = autoRefresh;
  saveConfig();
  
  if (!appState.isRemote) {
    await loadDirectory(newRootPath);
    
    if (autoRefresh) {
      await startWatching();
    } else {
      await stopWatching();
    }
  }
  
  closeSettings();
  showNotification('✅', 'Paramètres sauvegardés');
}

async function browseForDirectory() {
  const result = await window.electronAPI.selectDirectory();
  if (result.success && !result.canceled) {
    elements.inputRootPath.value = result.path;
  }
}

// ================================================
// INTERFACE UTILISATEUR
// ================================================

function updateUI() {
  elements.currentPath.textContent = appState.currentPath;
  
  const count = appState.files.length;
  elements.itemCount.textContent = count === 0 ? 'Aucun élément' :
    count === 1 ? '1 élément' : `${count} éléments`;
  
  const isRoot = appState.currentPath === appState.rootPath || 
                  appState.currentPath === '/' ||
                  appState.currentPath.split(/[/\\]/).filter(p => p).length <= 1;
  elements.btnParent.disabled = isRoot && !appState.isRemote;
}

function showLoading() {
  elements.loadingSpinner.style.display = 'flex';
  elements.emptyState.style.display = 'none';
  elements.errorState.style.display = 'none';
}

function hideLoading() {
  elements.loadingSpinner.style.display = 'none';
}

function showError(message) {
  hideLoading();
  elements.errorState.style.display = 'flex';
  elements.errorMessage.textContent = message;
  elements.fileList.innerHTML = '';
  elements.fileList.appendChild(elements.errorState);
}

function updateTimestamp() {
  const now = new Date();
  const timeStr = now.toLocaleTimeString('fr-FR');
  elements.lastUpdateTime.textContent = timeStr;
  appState.lastUpdate = now;
}

// ================================================
// NOTIFICATIONS
// ================================================

function showNotification(icon, text, type = 'info') {
  elements.notificationIcon.textContent = icon;
  elements.notificationText.textContent = text;
  elements.notification.classList.add('show');
  
  setTimeout(() => {
    elements.notification.classList.remove('show');
  }, 3000);
}

// ================================================
// EVENT LISTENERS
// ================================================

function attachEventListeners() {
  // Navigation
  elements.btnParent.onclick = goToParent;
  elements.btnHome.onclick = goToRoot;
  elements.btnRefresh.onclick = refresh;
  elements.btnOpenExternal.onclick = openInExternalExplorer;
  elements.btnUpload.onclick = uploadRemoteFile;
  
  // Connexion
  elements.btnConnect.onclick = openConnectModal;
  elements.btnCloseConnect.onclick = closeConnectModal;
  elements.btnCancelConnect.onclick = closeConnectModal;
  elements.btnDoConnect.onclick = doConnect;
  elements.btnDisconnect.onclick = disconnectRemote;
  
  // Paramètres
  elements.btnSettings.onclick = openSettings;
  elements.btnCloseModal.onclick = closeSettings;
  elements.btnCancel.onclick = closeSettings;
  elements.btnSave.onclick = saveSettings;
  elements.btnBrowse.onclick = browseForDirectory;
  
  // Fermer modals au clic sur overlay
  elements.modalSettings.onclick = (e) => {
    if (e.target === elements.modalSettings) {
      closeSettings();
    }
  };
  
  elements.modalConnect.onclick = (e) => {
    if (e.target === elements.modalConnect) {
      closeConnectModal();
    }
  };
  
  // Fermer modals avec Escape
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (elements.modalSettings.classList.contains('active')) {
        closeSettings();
      }
      if (elements.modalConnect.classList.contains('active')) {
        closeConnectModal();
      }
    }
  });
}

// ================================================
// UTILITAIRES
// ================================================

function getFileIcon(item) {
  if (item.isDirectory) return '📁';
  
  const iconMap = {
    'js': '📜', 'ts': '📜', 'jsx': '⚛️', 'tsx': '⚛️',
    'py': '🐍', 'java': '☕', 'cpp': '⚙️', 'c': '⚙️',
    'cs': '🔷', 'php': '🐘', 'rb': '💎', 'go': '🔵', 'rs': '🦀',
    'html': '🌐', 'css': '🎨', 'scss': '🎨', 'sass': '🎨',
    'json': '📋', 'xml': '📋', 'yaml': '📋', 'yml': '📋',
    'csv': '📊', 'sql': '🗄️',
    'pdf': '📕', 'doc': '📃', 'docx': '📃', 'txt': '📄',
    'md': '📝', 'rtf': '📄',
    'xls': '📊', 'xlsx': '📊', 'ppt': '📊', 'pptx': '📊',
    'jpg': '🖼️', 'jpeg': '🖼️', 'png': '🖼️', 'gif': '🖼️',
    'svg': '🎨', 'bmp': '🖼️', 'ico': '🖼️', 'webp': '🖼️',
    'mp4': '🎬', 'avi': '🎬', 'mov': '🎬', 'mkv': '🎬',
    'webm': '🎬', 'flv': '🎬',
    'mp3': '🎵', 'wav': '🎵', 'flac': '🎵', 'ogg': '🎵',
    'aac': '🎵', 'm4a': '🎵',
    'zip': '📦', 'rar': '📦', '7z': '📦', 'tar': '📦', 'gz': '📦',
    'exe': '⚡', 'app': '⚡', 'dmg': '💿', 'iso': '💿',
    'env': '🔧', 'config': '🔧', 'conf': '🔧', 'ini': '🔧',
    'git': '🔀', 'gitignore': '🔀'
  };
  
  return iconMap[item.extension] || '📄';
}

function formatFileSize(bytes) {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return Math.round(bytes / Math.pow(k, i) * 100) / 100 + ' ' + sizes[i];
}

function formatDate(isoString) {
  const date = new Date(isoString);
  const now = new Date();
  const diffMs = now - date;
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMs / 3600000);
  const diffDays = Math.floor(diffMs / 86400000);
  
  if (diffMins < 1) return 'À l\'instant';
  if (diffMins < 60) return `Il y a ${diffMins} min`;
  if (diffHours < 24) return `Il y a ${diffHours}h`;
  if (diffDays < 7) return `Il y a ${diffDays}j`;
  
  return date.toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric'
  });
}

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

// ================================================
// DÉMARRAGE
// ================================================

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}

