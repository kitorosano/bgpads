import {
  parseRemoteCommand,
  parseRemoteCommandRequest,
  REMOTE_CONTROL_PORT,
  serializeRemoteCommandResponse,
  serializeRemoteState,
  type RemoteCommand,
  type RemoteCommandRequest,
  type RemoteCommandResponse,
  type RemoteState
} from '@bgpads/shared';
import { app } from 'electron';
import { createReadStream, existsSync, statSync } from 'fs';
import { createServer } from 'http';
import { extname, join, relative, resolve } from 'path';
import { WebSocketServer } from 'ws';

interface Props {
  onCommand: (command: RemoteCommand) => void;
  onCommandRequest?: (request: RemoteCommandRequest) => Promise<RemoteCommandResponse>;
}

const getRemoteDistPath = (): string => {
  if (app.isPackaged) {
    return join(process.resourcesPath, 'remote');
  }

  return resolve(app.getAppPath(), '..', 'remote', 'dist');
};

const CONTENT_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon'
};

export const createRemoteControlServer = ({ onCommand, onCommandRequest }: Props) => {
  const remoteDistPath = getRemoteDistPath();

  const httpServer = createServer((request, response) => {
    const url = new URL(request.url ?? '/', 'http://localhost');
    const requestPath = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);

    const rootPath = resolve(remoteDistPath);
    const filePath = resolve(rootPath, requestPath);
    const relativePath = relative(rootPath, filePath);

    if (relativePath.startsWith('..') || relativePath.includes(':')) {
      response.writeHead(403);
      response.end();
      return;
    }

    if (!existsSync(filePath) || !statSync(filePath).isFile()) {
      response.writeHead(404);
      response.end();
      return;
    }

    const contentType =
      CONTENT_TYPES[extname(filePath).toLowerCase()] ?? 'application/octet-stream';

    response.writeHead(200, {
      'Content-Type': contentType
    });

    createReadStream(filePath).pipe(response);
  });

  const server = new WebSocketServer({
    server: httpServer
  });

  httpServer.listen(REMOTE_CONTROL_PORT);

  let currentState: RemoteState | null = null;
  let lastSerializedState: string | null = null;

  server.on('connection', (socket) => {
    console.log('[RemoteControl] Client connected');

    if (currentState) {
      socket.send(serializeRemoteState(currentState));
    }

    socket.on('message', async (data) => {
      const message = data.toString();

      const request = parseRemoteCommandRequest(message);

      if (request) {
        let response: RemoteCommandResponse;

        if (!onCommandRequest) {
          response = {
            type: 'command.response',
            requestId: request.requestId,
            success: false,
            error: {
              code: 'NOT_IMPLEMENTED',
              message: 'Command acknowledgments are not available yet'
            }
          };
        } else {
          try {
            response = await onCommandRequest(request);
          } catch (error) {
            console.error('[RemoteControl] Command failed:', error);

            response = {
              type: 'command.response',
              requestId: request.requestId,
              success: false,
              error: {
                code: 'COMMAND_FAILED',
                message: 'Failed to execute remote command'
              }
            };
          }
        }

        // La respuesta debe corresponder a esta solicitud.
        if (response.requestId !== request.requestId) {
          console.error('[RemoteControl] Mismatched response ID');
          return;
        }

        // Respondemos únicamente al cliente que envió el comando.
        if (socket.readyState === socket.OPEN) {
          socket.send(serializeRemoteCommandResponse(response));
        }

        return;
      }

      // Compatibilidad temporal con comandos anteriores.
      const command = parseRemoteCommand(message);

      if (!command) {
        console.warn('[RemoteControl] Invalid command received');
        return;
      }

      onCommand(command);
    });

    socket.on('close', () => {
      console.log('[RemoteControl] Client disconnected');
    });
  });

  server.on('listening', () => {
    console.log(`[RemoteControl] Listening on port ${REMOTE_CONTROL_PORT}`);
  });

  server.on('error', (error) => {
    console.error('[RemoteControl] Server error:', error);
  });

  const updateState = (state: RemoteState) => {
    const message = serializeRemoteState(state);
    if (message === lastSerializedState) return;

    currentState = state;
    lastSerializedState = message;

    server.clients.forEach((client) => {
      if (client.readyState === client.OPEN) {
        client.send(message);
      }
    });
  };

  return {
    updateState,
    close: () => {
      server.close();
      httpServer.close();
    }
  };
};
