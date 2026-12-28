import type { RemoteCommand } from '@bgpads/shared';

export type ConnectionStatus =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'disconnecting';

export type RemoteCommandResult =
  | {
      ok: true;
    }
  | {
      ok: false;
      code: string;
      message: string;
    };

export type SendRemoteCommand = (command: RemoteCommand) => Promise<RemoteCommandResult>;
