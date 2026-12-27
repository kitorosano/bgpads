import { RemoteState } from '@bgpads/shared';
import { electronApp, is, optimizer } from '@electron-toolkit/utils';
import { app, BrowserWindow, dialog, ipcMain, Menu, screen, shell } from 'electron';
import { readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import icon from '../../resources/icon.png?asset';
import {
  DEFAULT_ABOUT_WINDOW_HEIGHT,
  DEFAULT_ABOUT_WINDOW_WIDTH,
  DEFAULT_LANGUAGE,
  DEFAULT_SETTINGS_WINDOW_HEIGHT,
  DEFAULT_SETTINGS_WINDOW_WIDTH,
  MAIN_WINDOW_MIN_HEIGHT,
  MAIN_WINDOW_MIN_WIDTH
} from '../constants';
import { translations } from '../i18n';
import type { Language } from '../types';
import { readConfig, setupPersistence, writeConfig } from './persistence';
import { createRemoteCommandBridge } from './remoteCommandBridge';
import { createRemoteConnectionPayload, getRemoteConnectionInfo } from './remoteConnection';
import { createRemoteControlServer } from './remoteControlServer';
import { resolveTonalPadPath, validateTonalPadBank } from './tonalPadBank';

// Global reference to main window
let mainWindow: BrowserWindow | null = null;
const remoteCommandBridge = createRemoteCommandBridge({
  getMainWindow: () => mainWindow
});

const setMenu = (language: Language) => {
  const t = translations[language] || translations[DEFAULT_LANGUAGE];
  const template = [
    {
      label: t.file,
      submenu: [
        {
          label: t.remoteControl,
          click: () => ipcMain.emit('menu-open-remote')
        },
        {
          label: t.preferences,
          click: () => ipcMain.emit('menu-open-settings')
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
          click: () => ipcMain.emit('menu-open-about')
        }
      ]
    }
  ];
  const menu = Menu.buildFromTemplate(template as any);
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

  // Window Management
  let settingsWindow: BrowserWindow | null = null;
  let remoteWindow: BrowserWindow | null = null;
  let aboutWindow: BrowserWindow | null = null;

  const createAuxWindow = (
    path: string,
    title: string,
    width = DEFAULT_SETTINGS_WINDOW_WIDTH,
    height = DEFAULT_SETTINGS_WINDOW_HEIGHT
  ) => {
    const win = new BrowserWindow({
      width,
      height,
      title,
      autoHideMenuBar: true,
      icon,
      parent: mainWindow || undefined,
      modal: false, // Separate window, not modal
      webPreferences: {
        preload: join(__dirname, '../preload/index.js'),
        sandbox: false
      }
    });

    if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
      win.loadURL(`${process.env['ELECTRON_RENDERER_URL']}#${path}`);
    } else {
      win.loadFile(join(__dirname, '../renderer/index.html'), { hash: path });
    }

    return win;
  };

  ipcMain.on('menu-open-remote', () => {
    if (remoteWindow && !remoteWindow.isDestroyed()) {
      remoteWindow.focus();
      return;
    }

    remoteWindow = createAuxWindow('/remote', 'BGPads Remote', 400, 500);
  });

  ipcMain.on('menu-open-settings', () => {
    if (settingsWindow && !settingsWindow.isDestroyed()) {
      settingsWindow.focus();
      return;
    }
    settingsWindow = createAuxWindow('/settings', 'Preferences');
  });

  ipcMain.on('menu-open-about', () => {
    if (aboutWindow && !aboutWindow.isDestroyed()) {
      aboutWindow.focus();
      return;
    }
    aboutWindow = createAuxWindow(
      '/about',
      'About',
      DEFAULT_ABOUT_WINDOW_WIDTH,
      DEFAULT_ABOUT_WINDOW_HEIGHT
    );
  });

  const remoteControlServer = createRemoteControlServer({
    onCommand: (command) => {
      mainWindow?.webContents.send('remote-command', command);
    },
    onCommandRequest: (request) => remoteCommandBridge.dispatch(request)
  });
  ipcMain.on('remote-command-response', (event, response: unknown) => {
    remoteCommandBridge.handleResponse(event.sender, response);
  });
  ipcMain.on('remote-state-update', (_event, state: RemoteState) => {
    remoteControlServer.updateState(state);
  });

  ipcMain.handle('broadcast-settings-change', (_event, config) => {
    // Update menu language if changed
    if (config.language) {
      setMenu(config.language);
    }
    // Broadcast to all windows
    BrowserWindow.getAllWindows().forEach((win) => {
      win.webContents.send('settings-changed', config);
    });
  });

  ipcMain.handle('dialog-open-file', async () => {
    if (!mainWindow) return null;
    const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, {
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'Audio', extensions: ['mp3'] }]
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
      writeFileSync(filePath, content, 'utf-8');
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
      const content = readFileSync(filePaths[0], 'utf-8');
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

    return validateTonalPadBank(filePaths[0]);
  });

  ipcMain.handle('validate-tonal-pad-bank', (_event, directoryPath: string) => {
    return validateTonalPadBank(directoryPath);
  });

  ipcMain.handle('resolve-tonal-pad-path', (_event, directoryPath: string, key: string) => {
    return resolveTonalPadPath(directoryPath, key);
  });

  ipcMain.handle('get-remote-connection-info', () => {
    return getRemoteConnectionInfo();
  });
  ipcMain.handle('get-remote-connection-payload', () => {
    const connectionInfo = getRemoteConnectionInfo();
    if (!connectionInfo) return null;

    return createRemoteConnectionPayload();
  });

  createWindow();

  app.on('activate', function () {
    // On macOS it's common to re-create a window in the app when the
    // dock icon is clicked and there are no other windows open.
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });

  app.on('before-quit', () => {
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
