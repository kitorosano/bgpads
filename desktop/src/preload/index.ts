import type {
  RemoteClientInfo,
  RemoteCommandRequest,
  RemoteCommandResponse,
  RemoteSecurityConfig,
  RemoteState
} from '@bgpads/shared';
import { electronAPI } from '@electron-toolkit/preload';
import { contextBridge, ipcRenderer, webUtils } from 'electron';
import type {
  RelayConfigUpdate,
  RelayStatusSnapshot,
  RemoteConnectionOptions,
  TonalPadBankValidation
} from '../types';

const api = {
  loadConfig: (): Promise<unknown> => ipcRenderer.invoke('load-config'),
  saveConfig: (config: unknown): Promise<boolean> => ipcRenderer.invoke('save-config', config),

  readBuffer: (path: string): Promise<Uint8Array> => ipcRenderer.invoke('read-buffer', path),
  getPathForFile: (file: File): string => webUtils.getPathForFile(file),

  openFileDialog: (): Promise<string[] | null> => ipcRenderer.invoke('dialog-open-file'),
  saveTracksFile: (content: string): Promise<boolean> =>
    ipcRenderer.invoke('save-tracks-file', content),
  loadTracksFile: (): Promise<Electron.IpcRendererEvent> => ipcRenderer.invoke('load-tracks-file'),

  checkFilesExist: (paths: string[]): Promise<Record<string, boolean>> =>
    ipcRenderer.invoke('check-files-exist', paths),
  selectReplacementAudioFile: (defaultPath?: string): Promise<string | null> =>
    ipcRenderer.invoke('select-replacement-audio-file', defaultPath),
  searchMissingFilesInDirectory: (
    entries: Array<{ trackId: string; originalPath: string }>
  ): Promise<{ directory: string; matches: Record<string, string> } | null> =>
    ipcRenderer.invoke('search-missing-files-in-directory', entries),

  selectTonalPadBank: (): Promise<TonalPadBankValidation | null> =>
    ipcRenderer.invoke('select-tonal-pad-bank'),
  validateTonalPadBank: (path: string): Promise<TonalPadBankValidation> =>
    ipcRenderer.invoke('validate-tonal-pad-bank', path),
  watchTonalPadBank: (path: string): Promise<void> =>
    ipcRenderer.invoke('watch-tonal-pad-bank', path),
  unwatchTonalPadBank: (): Promise<void> => ipcRenderer.invoke('unwatch-tonal-pad-bank'),
  onTonalPadBankChanged: (callback: (validation: TonalPadBankValidation) => void) => {
    const subscription = (_event: Electron.IpcRendererEvent, validation: TonalPadBankValidation) =>
      callback(validation);
    ipcRenderer.on('tonal-pad-bank-changed', subscription);
    return () => ipcRenderer.removeListener('tonal-pad-bank-changed', subscription);
  },
  resolveTonalPadPath: (directoryPath: string, key: string): Promise<string> =>
    ipcRenderer.invoke('resolve-tonal-pad-path', directoryPath, key),

  getRemoteConnectionOptions: (): Promise<RemoteConnectionOptions> =>
    ipcRenderer.invoke('get-remote-connection-options'),

  getRemoteClients: (): Promise<RemoteClientInfo[]> => ipcRenderer.invoke('get-remote-clients'),
  disconnectRemoteClient: (clientId: string): Promise<boolean> =>
    ipcRenderer.invoke('disconnect-remote-client', clientId),
  onRemoteClientsChanged: (callback: (clients: RemoteClientInfo[]) => void) => {
    const subscription = (_event: Electron.IpcRendererEvent, clients: RemoteClientInfo[]) =>
      callback(clients);
    ipcRenderer.on('remote-clients-changed', subscription);
    return () => ipcRenderer.removeListener('remote-clients-changed', subscription);
  },
  getRemoteSecurity: (): Promise<RemoteSecurityConfig> => ipcRenderer.invoke('get-remote-security'),
  setRemoteSecurity: (config: RemoteSecurityConfig): Promise<RemoteSecurityConfig> =>
    ipcRenderer.invoke('set-remote-security', config),

  getRelayStatus: (): Promise<RelayStatusSnapshot> => ipcRenderer.invoke('get-relay-status'),
  setRelayConfig: (config: RelayConfigUpdate): Promise<RelayStatusSnapshot> =>
    ipcRenderer.invoke('set-relay-config', config),
  requestRelayPairingCode: (): Promise<RelayStatusSnapshot> =>
    ipcRenderer.invoke('request-relay-pairing-code'),
  onRelayStatusChanged: (callback: (status: RelayStatusSnapshot) => void) => {
    const subscription = (_event: Electron.IpcRendererEvent, status: RelayStatusSnapshot) =>
      callback(status);
    ipcRenderer.on('relay-status-changed', subscription);
    return () => ipcRenderer.removeListener('relay-status-changed', subscription);
  },

  updateRemoteState: (state: RemoteState): void => {
    ipcRenderer.send('remote-state-update', state);
  },

  onMenuAddAudio: (callback: () => void) => {
    const subscription = (_event: Electron.IpcRendererEvent) => callback();
    ipcRenderer.on('menu-add-audio', subscription);
    return () => ipcRenderer.removeListener('menu-add-audio', subscription);
  },
  onMenuClearPads: (callback: () => void) => {
    const subscription = (_event: Electron.IpcRendererEvent) => callback();
    ipcRenderer.on('menu-clear-pads', subscription);
    return () => ipcRenderer.removeListener('menu-clear-pads', subscription);
  },
  onMenuOpenSettings: (callback: () => void) => {
    const subscription = (_event: Electron.IpcRendererEvent) => callback();
    ipcRenderer.on('menu-open-settings', subscription);
    return () => ipcRenderer.removeListener('menu-open-settings', subscription);
  },
  onMenuOpenRemote: (callback: () => void) => {
    const subscription = (_event: Electron.IpcRendererEvent) => callback();
    ipcRenderer.on('menu-open-remote', subscription);
    return () => ipcRenderer.removeListener('menu-open-remote', subscription);
  },
  onMenuOpenRemoteGuide: (callback: () => void) => {
    const subscription = (_event: Electron.IpcRendererEvent) => callback();
    ipcRenderer.on('menu-open-remote-guide', subscription);
    return () => ipcRenderer.removeListener('menu-open-remote-guide', subscription);
  },
  onMenuOpenAbout: (callback: () => void) => {
    const subscription = (_event: Electron.IpcRendererEvent) => callback();
    ipcRenderer.on('menu-open-about', subscription);
    return () => ipcRenderer.removeListener('menu-open-about', subscription);
  },

  onMenuExportTracks: (callback: () => void) => {
    const subscription = (_event: Electron.IpcRendererEvent) => callback();
    ipcRenderer.on('menu-export-tracks', subscription);
    return () => ipcRenderer.removeListener('menu-export-tracks', subscription);
  },
  onMenuImportTracks: (callback: () => void) => {
    const subscription = (_event: Electron.IpcRendererEvent) => callback();
    ipcRenderer.on('menu-import-tracks', subscription);
    return () => ipcRenderer.removeListener('menu-import-tracks', subscription);
  },

  onRemoteCommandRequest: (callback: (request: RemoteCommandRequest) => void) => {
    const subscription = (_event: Electron.IpcRendererEvent, request: RemoteCommandRequest) =>
      callback(request);
    ipcRenderer.on('remote-command-request', subscription);
    return () => ipcRenderer.removeListener('remote-command-request', subscription);
  },

  sendRemoteCommandResponse: (response: RemoteCommandResponse): void => {
    ipcRenderer.send('remote-command-response', response);
  }
};

// Use `contextBridge` APIs to expose Electron APIs to
// renderer only if context isolation is enabled, otherwise
// just add to the DOM global.
if (process.contextIsolated) {
  try {
    contextBridge.exposeInMainWorld('electron', electronAPI);
    contextBridge.exposeInMainWorld('api', api);
  } catch (error) {
    console.error(error);
  }
} else {
  // @ts-ignore (define in dts)
  window.electron = electronAPI;
  // @ts-ignore (define in dts)
  window.api = api;
}
