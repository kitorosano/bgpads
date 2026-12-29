import { type RemoteClientInfo, type RemoteSecurityConfig, type RemoteState } from '@bgpads/shared';
import { electronApp, is, optimizer } from '@electron-toolkit/utils';
import { randomInt } from 'crypto';
import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  type MenuItemConstructorOptions,
  screen,
  shell
} from 'electron';
import { promises as fsPromises } from 'fs';
import { join } from 'path';
import icon from '../../resources/icon.png?asset';
import { DEFAULT_LANGUAGE, MAIN_WINDOW_MIN_HEIGHT, MAIN_WINDOW_MIN_WIDTH } from '../constants';
import { translations } from '../i18n';
import type { Language } from '../types';
import { setupAutoUpdater } from './autoUpdater';
import {
  checkFilesExist,
  searchMissingFilesInDirectory,
  selectReplacementAudioFile,
  type MissingFileSearchEntry
} from './fileRelocation';
import { readConfig, setupPersistence, writeConfig } from './persistence';
import { createRemoteCommandBridge } from './remoteCommandBridge';
import { getRemoteConnectionOptions } from './remoteConnection';
import { createRemoteControlServer } from './remoteControlServer';
import {
  resolveTonalPadPath,
  stopWatchingTonalPadBank,
  validateTonalPadBank,
  watchTonalPadBank
} from './tonalPadBank';

const REMOTE_PIN_PATTERN = /^\d{4,6}$/;

const generateRandomPin = (excludePin?: string): string => {
  let candidate = String(randomInt(1000, 10000));
  while (excludePin && candidate === excludePin) {
    candidate = String(randomInt(1000, 10000));
  }
  return candidate;
};

const loadInitialRemoteSecurity = (): RemoteSecurityConfig => {
  const rawConfig = readConfig()?.remoteSecurity;
  const candidate =
    rawConfig && typeof rawConfig === 'object' && !Array.isArray(rawConfig)
      ? (rawConfig as Record<string, unknown>)
      : null;

  const requirePin = typeof candidate?.requirePin === 'boolean' ? candidate.requirePin : false;
  const rawPin = typeof candidate?.pin === 'string' ? candidate.pin.trim() : '';
  const pin = REMOTE_PIN_PATTERN.test(rawPin) ? rawPin : generateRandomPin();

  return { requirePin, pin };
};

const sanitizeRemoteSecurityUpdate = (next: unknown, currentPin: string): RemoteSecurityConfig => {
  if (!next || typeof next !== 'object' || Array.isArray(next)) {
    throw new Error('Invalid remote security configuration');
  }

  const candidate = next as Record<string, unknown>;
  if (typeof candidate.requirePin !== 'boolean') {
    throw new Error('Invalid requirePin flag');
  }

  const requirePin = candidate.requirePin;
  const rawPin = typeof candidate.pin === 'string' ? candidate.pin.trim() : '';

  if (requirePin) {
    if (rawPin.length === 0) {
      return {
        requirePin: true,
        pin: generateRandomPin(currentPin)
      };
    }

    if (!REMOTE_PIN_PATTERN.test(rawPin)) {
      throw new Error('PIN must be 4 to 6 numeric digits');
    }

    return {
      requirePin: true,
      pin: rawPin
    };
  }

  if (rawPin.length > 0 && !REMOTE_PIN_PATTERN.test(rawPin)) {
    throw new Error('PIN must be 4 to 6 numeric digits');
  }

  const preservedPin = REMOTE_PIN_PATTERN.test(rawPin)
    ? rawPin
    : REMOTE_PIN_PATTERN.test(currentPin)
      ? currentPin
      : generateRandomPin();

  return {
    requirePin: false,
    pin: preservedPin
  };
};

// Global reference to main window
let mainWindow: BrowserWindow | null = null;
const remoteCommandBridge = createRemoteCommandBridge({
  getMainWindow: () => mainWindow
});

const navigateMainWindow = (
  channel: 'menu-open-remote' | 'menu-open-settings' | 'menu-open-about'
) => {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) {
    mainWindow.restore();
  }
  mainWindow.show();
  mainWindow.focus();
  mainWindow.webContents.send(channel);
};

const setMenu = (language: Language) => {
  const t = translations[language] || translations[DEFAULT_LANGUAGE];
  const template: MenuItemConstructorOptions[] = [
    {
      label: t.file,
      submenu: [
        {
          label: t.remoteControl,
          click: () => navigateMainWindow('menu-open-remote')
        },
        {
          label: t.preferences,
          click: () => navigateMainWindow('menu-open-settings')
        },
        { label: t.quit, role: 'quit' }
      ]
    },
    {
      label: t.setlist,
      submenu: [
        {
          label: t.importTracks,
          click: () => mainWindow?.webContents.send('menu-import-tracks')
        },
        {
          label: t.exportTracks,
          click: () => mainWindow?.webContents.send('menu-export-tracks')
        }
      ]
    },
    {
      label: t.pads,
      submenu: [
        {
          label: t.addAudio,
          click: () => mainWindow?.webContents.send('menu-add-audio')
        },
        {
          label: t.clearPads,
          click: () => mainWindow?.webContents.send('menu-clear-pads')
        }
      ]
    },
    {
      label: t.help,
      submenu: [
        {
          label: t.about,
          click: () => navigateMainWindow('menu-open-about')
        }
      ]
    }
  ];
  const menu = Menu.buildFromTemplate(template);
  Menu.setApplicationMenu(menu);
};

function createWindow(): void {
  // Get primary display work area
  const primaryDisplay = screen.getPrimaryDisplay();
  const { width, height } = primaryDisplay.workAreaSize;

  // Create the browser window.
  mainWindow = new BrowserWindow({
    width: width,
    height: height,
    minWidth: MAIN_WINDOW_MIN_WIDTH,
    minHeight: MAIN_WINDOW_MIN_HEIGHT,
    show: false,
    autoHideMenuBar: false,
    icon,
    ...(process.platform === 'linux' ? { icon } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false
    }
  });

  mainWindow.on('ready-to-show', () => {
    mainWindow!.show();
  });

  mainWindow.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url);
    return { action: 'deny' };
  });

  // Initial menu (default to Spanish, will be updated by renderer or persistence later)
  setMenu(DEFAULT_LANGUAGE);

  // Restore Window State
  const config = readConfig();
  if (config && config.windowState) {
    const { width, height, x, y, maximized } = config.windowState;
    if (maximized) {
      mainWindow.maximize();
    } else {
      if (width && height) {
        mainWindow.setSize(width, height);
      }
      if (x !== undefined && y !== undefined) {
        mainWindow.setPosition(x, y);
      }
    }
  }

  // Save Window State Logic
  let saveTimeout: NodeJS.Timeout | null = null;
  const saveWindowState = () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;

    if (saveTimeout) clearTimeout(saveTimeout);

    saveTimeout = setTimeout(() => {
      if (!mainWindow || mainWindow.isDestroyed()) return;

      const maximized = mainWindow.isMaximized();
      const bounds = mainWindow.getBounds();

      const currentConfig = readConfig() || {};
      const newConfig = {
        ...currentConfig,
        windowState: {
          x: bounds.x,
          y: bounds.y,
          width: bounds.width,
          height: bounds.height,
          maximized
        }
      };

      writeConfig(newConfig);

      // Notify renderer of update if needed, though usually renderer drives updates.
      // In this case, we just save silently to disk for next boot.
    }, 500); // Debounce 500ms
  };

  mainWindow.on('resize', saveWindowState);
  mainWindow.on('move', saveWindowState);
  mainWindow.on('maximize', saveWindowState);
  mainWindow.on('unmaximize', saveWindowState);

  mainWindow.on('closed', () => {
    stopWatchingTonalPadBank();
    remoteCommandBridge.rejectAll('RENDERER_UNAVAILABLE', 'Desktop window was closed');
    mainWindow = null;
  });

  mainWindow.webContents.on('render-process-gone', () => {
    remoteCommandBridge.rejectAll('RENDERER_UNAVAILABLE', 'Desktop renderer process exited');
  });

  mainWindow.webContents.on('did-start-navigation', (_event, _url, isInPlace) => {
    if (!isInPlace) {
      remoteCommandBridge.rejectAll('RENDERER_UNAVAILABLE', 'Desktop renderer reloaded');
    }
  });

  // IPC handler for window resizing
  ipcMain.handle('resize-window', (_event, { width, height }) => {
    if (!mainWindow) return;
    const currentSize = mainWindow.getSize();
    const newWidth = Math.max(width, 100);
    const newHeight = Math.max(height, 100);

    // Only resize if significantly different
    if (Math.abs(currentSize[0] - newWidth) > 50 || Math.abs(currentSize[1] - newHeight) > 50) {
      mainWindow.setSize(newWidth, newHeight, true);
    }
  });

  // HMR for renderer base on electron-vite cli.
  // Load the remote URL for development or the local html file for production.
  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL']);
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'));
  }
}

// This method will be called when Electron has finished
// initialization and is ready to create browser windows.
// Some APIs can only be used after this event occurs.
app.whenReady().then(() => {
  // Set app user model id for windows
  electronApp.setAppUserModelId('com.electron');

  // Default open or close DevTools by F12 in development
  // and ignore CommandOrControl + R in production.
  // see https://github.com/alex8088/electron-toolkit/tree/master/packages/utils
  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window);
  });

  setupPersistence();

  let currentRemoteSecurity = loadInitialRemoteSecurity();

  const remoteControlServer = createRemoteControlServer({
    onCommandRequest: (request) => remoteCommandBridge.dispatch(request),
    initialSecurity: currentRemoteSecurity,
    onClientsChange: (clients: RemoteClientInfo[]) => {
      if (!mainWindow || mainWindow.isDestroyed()) return;
      mainWindow.webContents.send('remote-clients-changed', clients);
    }
  });
  ipcMain.on('remote-command-response', (event, response: unknown) => {
    remoteCommandBridge.handleResponse(event.sender, response);
  });
  ipcMain.on('remote-state-update', (_event, state: RemoteState) => {
    remoteControlServer.updateState(state);
  });

  ipcMain.handle('get-remote-clients', () => {
    return remoteControlServer.getConnectedClients();
  });

  ipcMain.handle('disconnect-remote-client', (_event, clientId: string) => {
    if (typeof clientId !== 'string' || !clientId.trim()) return false;
    return remoteControlServer.disconnectClient(clientId);
  });

  ipcMain.handle('get-remote-security', () => {
    return currentRemoteSecurity;
  });

  ipcMain.handle('set-remote-security', (_event, next: RemoteSecurityConfig) => {
    const sanitized = sanitizeRemoteSecurityUpdate(next, currentRemoteSecurity.pin);
    currentRemoteSecurity = sanitized;
    const existingConfig = readConfig();
    const updatedConfig = {
      ...(existingConfig || {}),
      remoteSecurity: sanitized
    };
    writeConfig(updatedConfig);
    if (existingConfig && 'tracks' in existingConfig && mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('settings-changed', updatedConfig);
    }
    remoteControlServer.setSecurityConfig(sanitized);
    return sanitized;
  });

  ipcMain.handle('broadcast-settings-change', (event, config) => {
    const isPlainConfig = config !== null && typeof config === 'object' && !Array.isArray(config);
    let configToBroadcast = config;

    if (isPlainConfig) {
      const candidateSecurity = (config as Record<string, unknown>).remoteSecurity as
        Partial<RemoteSecurityConfig> | undefined;
      const matchesCurrentSecurity =
        candidateSecurity !== null &&
        typeof candidateSecurity === 'object' &&
        candidateSecurity.requirePin === currentRemoteSecurity.requirePin &&
        candidateSecurity.pin === currentRemoteSecurity.pin;

      if (!matchesCurrentSecurity) {
        configToBroadcast = {
          ...(readConfig() || {}),
          ...(config as Record<string, unknown>),
          remoteSecurity: currentRemoteSecurity
        };
        writeConfig(configToBroadcast);
      }
    }

    // Update menu language if changed
    if (configToBroadcast?.language) {
      setMenu(configToBroadcast.language);
    }
    // Broadcast to any other open windows (skip sender to avoid redundant re-hydration)
    BrowserWindow.getAllWindows().forEach((win) => {
      if (win.webContents.id !== event.sender.id) {
        win.webContents.send('settings-changed', configToBroadcast);
      }
    });
  });

  ipcMain.handle('dialog-open-file', async () => {
    if (!mainWindow) return null;
    const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, {
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'Audio', extensions: ['mp3', 'wav', 'ogg', 'flac', 'm4a'] }]
    });
    if (canceled) return null;
    return filePaths;
  });

  ipcMain.handle('save-tracks-file', async (_event, content: string) => {
    if (!mainWindow) return false;
    const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
      filters: [{ name: 'JSON', extensions: ['json'] }],
      defaultPath: 'my-tracks.json'
    });

    if (canceled || !filePath) return false;

    try {
      await fsPromises.writeFile(filePath, content, 'utf-8');
      return true;
    } catch (e) {
      console.error('Failed to save file:', e);
      return false;
    }
  });

  ipcMain.handle('load-tracks-file', async () => {
    if (!mainWindow) return null;
    const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, {
      properties: ['openFile'],
      filters: [{ name: 'JSON', extensions: ['json'] }]
    });

    if (canceled || filePaths.length === 0) return null;

    try {
      const content = await fsPromises.readFile(filePaths[0], 'utf-8');
      return JSON.parse(content);
    } catch (e) {
      console.error('Failed to load file:', e);
      return null;
    }
  });

  ipcMain.handle('select-tonal-pad-bank', async () => {
    if (!mainWindow) return null;

    const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, {
      properties: ['openDirectory']
    });

    if (canceled || filePaths.length === 0) return null;

    return await validateTonalPadBank(filePaths[0]);
  });

  ipcMain.handle('validate-tonal-pad-bank', async (_event, directoryPath: string) => {
    return await validateTonalPadBank(directoryPath);
  });

  ipcMain.handle('watch-tonal-pad-bank', (_event, directoryPath: string) => {
    watchTonalPadBank(directoryPath, (validation) => {
      if (!mainWindow || mainWindow.isDestroyed()) return;
      mainWindow.webContents.send('tonal-pad-bank-changed', validation);
    });
  });

  ipcMain.handle('unwatch-tonal-pad-bank', () => {
    stopWatchingTonalPadBank();
  });

  ipcMain.handle('resolve-tonal-pad-path', (_event, directoryPath: string, key: string) => {
    return resolveTonalPadPath(directoryPath, key);
  });

  ipcMain.handle('check-files-exist', async (_event, paths: unknown) => {
    if (!Array.isArray(paths)) {
      return {};
    }

    const validPaths = paths.filter(
      (p): p is string => typeof p === 'string' && p.trim().length > 0
    );
    return await checkFilesExist(validPaths);
  });

  ipcMain.handle('select-replacement-audio-file', async (_event, defaultPath: unknown) => {
    const safeDefaultPath =
      typeof defaultPath === 'string' && defaultPath.trim().length > 0 ? defaultPath : undefined;
    return await selectReplacementAudioFile(mainWindow, safeDefaultPath);
  });

  ipcMain.handle('search-missing-files-in-directory', async (_event, entries: unknown) => {
    if (!Array.isArray(entries)) {
      return null;
    }

    const validEntries: MissingFileSearchEntry[] = [];
    for (const entry of entries) {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
      const candidate = entry as Record<string, unknown>;
      if (
        typeof candidate.trackId === 'string' &&
        candidate.trackId.length > 0 &&
        typeof candidate.originalPath === 'string' &&
        candidate.originalPath.trim().length > 0
      ) {
        validEntries.push({
          trackId: candidate.trackId,
          originalPath: candidate.originalPath
        });
      }
    }

    if (validEntries.length === 0) {
      return null;
    }

    return await searchMissingFilesInDirectory(mainWindow, validEntries);
  });

  ipcMain.handle('get-remote-connection-options', () => {
    return getRemoteConnectionOptions();
  });

  createWindow();
  setupAutoUpdater(() => mainWindow);

  app.on('activate', function () {
    // On macOS it's common to re-create a window in the app when the
    // dock icon is clicked and there are no other windows open.
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });

  app.on('before-quit', () => {
    stopWatchingTonalPadBank();
    remoteCommandBridge.rejectAll('SERVER_CLOSING', 'Desktop application is shutting down');
    remoteControlServer.close();
  });
});

// Quit when all windows are closed, except on macOS. There, it's common
// for applications and their menu bar to stay active until the user quits
// explicitly with Cmd + Q.
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
