import { app, BrowserWindow, dialog, type MessageBoxOptions } from 'electron';
import { autoUpdater, type UpdateDownloadedEvent, type UpdateInfo } from 'electron-updater';

type MainWindowGetter = () => BrowserWindow | null;

let isInitialized = false;
let isCheckingForUpdates = false;
let isDownloadingUpdate = false;
let isManualCheck = false;
let activeWindowGetter: MainWindowGetter = () => null;

const getActiveWindow = (): BrowserWindow | undefined => {
  const win = activeWindowGetter();
  if (!win || win.isDestroyed()) {
    return undefined;
  }

  return win;
};

const showUpdateDialog = (options: MessageBoxOptions) => {
  const win = getActiveWindow();
  if (win) {
    return dialog.showMessageBox(win, options);
  }

  return dialog.showMessageBox(options);
};

const runUpdateCheck = async (manual: boolean): Promise<void> => {
  if (!app.isPackaged) {
    return;
  }

  if (isCheckingForUpdates) {
    return;
  }

  isCheckingForUpdates = true;
  isManualCheck = manual;

  try {
    const result = await autoUpdater.checkForUpdates();

    if (!result) {
      const wasManual = isManualCheck;
      isManualCheck = false;

      if (wasManual) {
        try {
          await showUpdateDialog({
            type: 'info',
            title: 'Automatic Updates Unavailable',
            message: 'Automatic updates are not available for this installation.',
            detail: 'Please check the BGPads GitHub Releases page to download newer versions.',
            buttons: ['OK']
          });
        } catch (dialogError) {
          console.error('[AutoUpdater] Failed to display updater-disabled dialog:', dialogError);
        }
      }
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error('[AutoUpdater] Failed to check for updates:', message);

    if (isManualCheck) {
      isManualCheck = false;
      try {
        await showUpdateDialog({
          type: 'error',
          title: 'Update Check Failed',
          message: 'Could not check for updates right now.',
          detail: 'Please verify your internet connection and try again later.',
          buttons: ['OK']
        });
      } catch (dialogError) {
        console.error('[AutoUpdater] Failed to display update error dialog:', dialogError);
      }
    }
  } finally {
    isCheckingForUpdates = false;
  }
};

const initializeAutoUpdater = (): void => {
  if (isInitialized) {
    return;
  }

  isInitialized = true;

  // Never interrupt live worship audio playback with automatic downloads or forced restarts.
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.on('update-available', (info: UpdateInfo) => {
    isCheckingForUpdates = false;
    isManualCheck = false;

    void showUpdateDialog({
      type: 'info',
      title: 'Update Available',
      message: `BGPads v${info.version} is available.`,
      detail:
        'Would you like to download the update in the background? Current playback will not be interrupted.',
      buttons: ['Download in Background', 'Skip'],
      defaultId: 0,
      cancelId: 1
    })
      .then(({ response }) => {
        if (response !== 0 || isDownloadingUpdate) {
          return;
        }

        isDownloadingUpdate = true;
        void autoUpdater.downloadUpdate().catch((error: unknown) => {
          isDownloadingUpdate = false;
          const message = error instanceof Error ? error.message : String(error);
          console.error('[AutoUpdater] Failed to download update:', message);
        });
      })
      .catch((error: unknown) => {
        console.error('[AutoUpdater] Failed to show update-available dialog:', error);
      });
  });

  autoUpdater.on('update-not-available', () => {
    isCheckingForUpdates = false;

    if (!isManualCheck) {
      return;
    }

    isManualCheck = false;

    void showUpdateDialog({
      type: 'info',
      title: 'No Updates Available',
      message: `BGPads v${app.getVersion()} is already up to date.`,
      buttons: ['OK']
    }).catch((error: unknown) => {
      console.error('[AutoUpdater] Failed to show update-not-available dialog:', error);
    });
  });

  autoUpdater.on('update-downloaded', (event: UpdateDownloadedEvent) => {
    isDownloadingUpdate = false;

    void showUpdateDialog({
      type: 'info',
      title: 'Update Ready to Install',
      message: `BGPads v${event.version} has been downloaded.`,
      detail:
        'Restart now to install the update, or choose "Install on Quit" to keep your current session running.',
      buttons: ['Restart Now', 'Install on Quit'],
      defaultId: 1,
      cancelId: 1
    })
      .then(({ response }) => {
        if (response === 0) {
          autoUpdater.quitAndInstall(false, true);
        }
      })
      .catch((error: unknown) => {
        console.error('[AutoUpdater] Failed to show update-downloaded dialog:', error);
      });
  });

  autoUpdater.on('error', (error: Error) => {
    isCheckingForUpdates = false;
    isDownloadingUpdate = false;
    console.error('[AutoUpdater] Error:', error.message);

    if (!isManualCheck) {
      return;
    }

    isManualCheck = false;

    void showUpdateDialog({
      type: 'error',
      title: 'Update Error',
      message: 'An error occurred while checking for updates.',
      detail: error.message,
      buttons: ['OK']
    }).catch((dialogError: unknown) => {
      console.error('[AutoUpdater] Failed to show error dialog:', dialogError);
    });
  });
};

export const setupAutoUpdater = (getMainWindow: MainWindowGetter): void => {
  activeWindowGetter = getMainWindow;

  if (!app.isPackaged) {
    return;
  }

  const alreadyInitialized = isInitialized;
  initializeAutoUpdater();

  if (!alreadyInitialized) {
    void runUpdateCheck(false);
  }
};

export const checkForUpdatesManually = async (getMainWindow?: MainWindowGetter): Promise<void> => {
  if (getMainWindow) {
    activeWindowGetter = getMainWindow;
  }

  if (!app.isPackaged) {
    console.info('[AutoUpdater] Skipping manual update check in development mode');
    return;
  }

  initializeAutoUpdater();
  await runUpdateCheck(true);
};
