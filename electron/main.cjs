'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { app, BrowserWindow, Menu, ipcMain, shell } = require('electron');
const { createBiometricBridge } = require('./biometricBridge.cjs');

const APP_NAME = 'Nazareth Church System';
const APP_ID = 'com.nazarethchurch.system';
const DEFAULT_APP_URL = 'https://nazos-one.vercel.app/';

const appUrl = (process.env.NAZARETH_APP_URL || DEFAULT_APP_URL).trim();
const loadLocalDist = process.env.NAZARETH_LOAD_LOCAL === '1';

let mainWindow = null;
let biometricBridge = null;

function getAllowedOrigin() {
  try {
    return new URL(appUrl).origin;
  } catch {
    return new URL(DEFAULT_APP_URL).origin;
  }
}

function isTrustedSender(event) {
  const frameUrl = event?.senderFrame?.url || '';
  if (!frameUrl) return false;
  if (frameUrl.startsWith('file://')) {
    const normalized = frameUrl.replace(/\\/g, '/').toLowerCase();
    return normalized.includes('/electron/offline.html') || normalized.includes('/dist/index.html');
  }
  try {
    return new URL(frameUrl).origin === getAllowedOrigin();
  } catch {
    return false;
  }
}

function isSafeExternalUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function getWindowStatePath() {
  return path.join(app.getPath('userData'), 'window-state.json');
}

function readWindowState() {
  const defaults = { width: 1360, height: 860, isMaximized: false };
  try {
    const raw = fs.readFileSync(getWindowStatePath(), 'utf8');
    const parsed = JSON.parse(raw);
    return {
      width: Number.isFinite(parsed.width) && parsed.width >= 960 ? parsed.width : defaults.width,
      height: Number.isFinite(parsed.height) && parsed.height >= 640 ? parsed.height : defaults.height,
      x: Number.isFinite(parsed.x) ? parsed.x : undefined,
      y: Number.isFinite(parsed.y) ? parsed.y : undefined,
      isMaximized: Boolean(parsed.isMaximized),
    };
  } catch {
    return defaults;
  }
}

function saveWindowState(win) {
  if (!win || win.isDestroyed()) return;
  try {
    const isMaximized = win.isMaximized();
    const bounds = win.getNormalBounds();
    const state = {
      width: bounds.width,
      height: bounds.height,
      x: bounds.x,
      y: bounds.y,
      isMaximized,
    };
    const statePath = getWindowStatePath();
    fs.mkdirSync(path.dirname(statePath), { recursive: true });
    fs.writeFileSync(statePath, JSON.stringify(state, null, 2), 'utf8');
  } catch {
    // Non-fatal preference write failure
  }
}

async function loadPrimaryApp(win) {
  if (!win || win.isDestroyed()) return;
  if (loadLocalDist) {
    const distIndex = path.join(__dirname, '..', 'dist', 'index.html');
    await win.loadFile(distIndex);
    return;
  }
  await win.loadURL(appUrl);
}

async function checkServerReachable() {
  if (loadLocalDist) {
    return { online: true, target: 'local-dist' };
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const response = await fetch(appUrl, { method: 'HEAD', signal: controller.signal });
    return { online: response.ok || response.status < 500, status: response.status, target: appUrl };
  } catch (err) {
    return {
      online: false,
      target: appUrl,
      error: err instanceof Error ? err.message : 'Unable to reach server.',
    };
  } finally {
    clearTimeout(timeout);
  }
}

function buildAppMenu() {
  const template = [
    {
      label: 'File',
      submenu: [
        {
          label: 'Reload',
          accelerator: 'CmdOrCtrl+R',
          click: () => {
            if (mainWindow && !mainWindow.isDestroyed()) {
              loadPrimaryApp(mainWindow).catch(() => undefined);
            }
          },
        },
        { type: 'separator' },
        { role: 'quit', label: 'Exit' },
      ],
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
    {
      label: 'View',
      submenu: [
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
    {
      label: 'Window',
      submenu: [{ role: 'minimize' }, { role: 'close' }],
    },
    {
      label: 'Help',
      submenu: [
        {
          label: 'Open Download Page',
          click: () => {
            const downloadUrl = new URL('/download', getAllowedOrigin()).toString();
            shell.openExternal(downloadUrl);
          },
        },
        {
          label: 'Open Web App in Browser',
          click: () => {
            shell.openExternal(getAllowedOrigin());
          },
        },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function registerIpcHandlers() {
  ipcMain.handle('nazareth:get-app-info', (event) => {
    if (!isTrustedSender(event)) throw new Error('Unauthorized IPC sender.');
    return {
      name: APP_NAME,
      version: app.getVersion(),
      platform: process.platform,
      arch: process.arch,
      appUrl: loadLocalDist ? 'local-dist' : appUrl,
      mode: loadLocalDist ? 'local' : 'cloud-sync',
    };
  });

  ipcMain.handle('nazareth:check-connectivity', async (event) => {
    if (!isTrustedSender(event)) throw new Error('Unauthorized IPC sender.');
    return checkServerReachable();
  });

  ipcMain.handle('nazareth:reload-app', async (event) => {
    if (!isTrustedSender(event)) throw new Error('Unauthorized IPC sender.');
    if (mainWindow && !mainWindow.isDestroyed()) {
      await loadPrimaryApp(mainWindow);
    }
    return { ok: true };
  });

  ipcMain.handle('nazareth:biometric:status', (event) => {
    if (!isTrustedSender(event)) throw new Error('Unauthorized IPC sender.');
    return biometricBridge.getStatus();
  });

  ipcMain.handle('nazareth:biometric:adapters', (event) => {
    if (!isTrustedSender(event)) throw new Error('Unauthorized IPC sender.');
    return biometricBridge.listAdapters();
  });

  ipcMain.handle('nazareth:biometric:check-connection', async (event, device) => {
    if (!isTrustedSender(event)) throw new Error('Unauthorized IPC sender.');
    return biometricBridge.checkConnection(device);
  });

  ipcMain.handle('nazareth:biometric:initiate-enrollment', async (event, input) => {
    if (!isTrustedSender(event)) throw new Error('Unauthorized IPC sender.');
    return biometricBridge.initiateEnrollment(input);
  });

  ipcMain.handle('nazareth:biometric:revoke-enrollment', async (event, input) => {
    if (!isTrustedSender(event)) throw new Error('Unauthorized IPC sender.');
    return biometricBridge.revokeEnrollment(input);
  });

  ipcMain.handle('nazareth:biometric:queue-summary', (event) => {
    if (!isTrustedSender(event)) throw new Error('Unauthorized IPC sender.');
    return biometricBridge.getOfflineQueueSummary();
  });
}

function createMainWindow() {
  const saved = readWindowState();
  const iconPath = path.join(__dirname, 'icon.png');

  mainWindow = new BrowserWindow({
    title: APP_NAME,
    width: saved.width,
    height: saved.height,
    x: saved.x,
    y: saved.y,
    minWidth: 960,
    minHeight: 640,
    show: false,
    backgroundColor: '#F7F5FA',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      spellcheck: true,
      devTools: !app.isPackaged,
    },
  });

  if (saved.isMaximized) {
    mainWindow.maximize();
  }

  mainWindow.once('ready-to-show', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show();
    }
  });

  mainWindow.on('close', () => {
    saveWindowState(mainWindow);
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  // Restrict popup windows: allow only safe external http(s) URLs in default OS browser
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isSafeExternalUrl(url)) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  // Prevent navigation away from the trusted application origin
  mainWindow.webContents.on('will-navigate', (event, targetUrl) => {
    if (targetUrl.startsWith('file://')) {
      return;
    }
    try {
      const targetOrigin = new URL(targetUrl).origin;
      if (targetOrigin !== getAllowedOrigin()) {
        event.preventDefault();
        if (isSafeExternalUrl(targetUrl)) {
          shell.openExternal(targetUrl);
        }
      }
    } catch {
      event.preventDefault();
    }
  });

  // Show branded offline recovery page on top-level network failures
  mainWindow.webContents.on('did-fail-load', (_event, errorCode, _errorDescription, validatedURL, isMainFrame) => {
    if (!isMainFrame || errorCode === -3) return; // Ignore aborted/subframe loads
    if (validatedURL.startsWith('file://') && validatedURL.includes('offline.html')) return;
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.loadFile(path.join(__dirname, 'offline.html')).catch(() => undefined);
    }
  });

  loadPrimaryApp(mainWindow).catch(() => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.loadFile(path.join(__dirname, 'offline.html')).catch(() => undefined);
    }
  });
}

// Enforce single running desktop instance
const hasSingleInstanceLock = app.requestSingleInstanceLock();
if (!hasSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });

  app.setName(APP_NAME);
  if (process.platform === 'win32') {
    app.setAppUserModelId(APP_ID);
  }

  app.whenReady().then(() => {
    biometricBridge = createBiometricBridge(app.getPath('userData'));
    buildAppMenu();
    registerIpcHandlers();
    createMainWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createMainWindow();
      }
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}
