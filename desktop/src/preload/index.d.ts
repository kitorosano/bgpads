import type {
  RemoteClientInfo,
  RemoteCommandRequest,
  RemoteCommandResponse,
  RemoteSecurityConfig,
  RemoteState
} from '@bgpads/shared';
import { ElectronAPI } from '@electron-toolkit/preload';
import type {
  RelayConfigUpdate,
  RelayStatusSnapshot,
  RemoteConnectionOptions,
  TonalPadBankValidation
} from '../types';

declare global {
  interface Window {
    electron: ElectronAPI;
    api: {
      loadConfig: () => Promise<unknown>;
      saveConfig: (config: unknown) => Promise<boolean>;

      readBuffer: (path: string) => Promise<Uint8Array>;
      getPathForFile: (file: File) => string;

      openFileDialog: () => Promise<string[] | null>;
      saveTracksFile: (content: string) => Promise<boolean>;
      loadTracksFile: () => Promise<any>;

      checkFilesExist: (paths: string[]) => Promise<Record<string, boolean>>;
      selectReplacementAudioFile: (defaultPath?: string) => Promise<string | null>;
      searchMissingFilesInDirectory: (
        entries: Array<{ trackId: string; originalPath: string }>
      ) => Promise<{ directory: string; matches: Record<string, string> } | null>;

      selectTonalPadBank: () => Promise<TonalPadBankValidation | null>;
      validateTonalPadBank: (path: string) => Promise<TonalPadBankValidation>;
      watchTonalPadBank: (path: string) => Promise<void>;
      unwatchTonalPadBank: () => Promise<void>;
      onTonalPadBankChanged: (callback: (validation: TonalPadBankValidation) => void) => () => void;
      resolveTonalPadPath: (directoryPath: string, key: string) => Promise<string>;

      getRemoteConnectionOptions: () => Promise<RemoteConnectionOptions>;

      getRemoteClients: () => Promise<RemoteClientInfo[]>;
      disconnectRemoteClient: (clientId: string) => Promise<boolean>;
      onRemoteClientsChanged: (callback: (clients: RemoteClientInfo[]) => void) => () => void;
      getRemoteSecurity: () => Promise<RemoteSecurityConfig>;
      setRemoteSecurity: (config: RemoteSecurityConfig) => Promise<RemoteSecurityConfig>;

      getRelayStatus: () => Promise<RelayStatusSnapshot>;
      setRelayConfig: (config: RelayConfigUpdate) => Promise<RelayStatusSnapshot>;
      requestRelayPairingCode: () => Promise<RelayStatusSnapshot>;
      onRelayStatusChanged: (callback: (status: RelayStatusSnapshot) => void) => () => void;

      updateRemoteState: (state: RemoteState) => void;

      onMenuAddAudio: (callback: () => void) => () => void;
      onMenuClearPads: (callback: () => void) => () => void;
      onMenuOpenSettings: (callback: () => void) => () => void;
      onMenuOpenRemote: (callback: () => void) => () => void;
      onMenuOpenRemoteGuide: (callback: () => void) => () => void;
      onMenuOpenAbout: (callback: () => void) => () => void;

      onMenuExportTracks: (callback: () => void) => () => void;
      onMenuImportTracks: (callback: () => void) => () => void;

      onRemoteCommandRequest: (callback: (request: RemoteCommandRequest) => void) => () => void;
      sendRemoteCommandResponse: (response: RemoteCommandResponse) => void;
    };
  }
}
