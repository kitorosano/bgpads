import {
  isRemoteCommandResponse,
  type RemoteCommandRequest,
  type RemoteCommandResponse
} from '@bgpads/shared';
import type { BrowserWindow, WebContents } from 'electron';
import { REMOTE_COMMAND_TIMEOUT_MS } from '../constants';

interface PendingRemoteRequest {
  resolve: (response: RemoteCommandResponse) => void;
  timeoutId: NodeJS.Timeout;
}

interface RemoteCommandBridgeOptions {
  getMainWindow: () => BrowserWindow | null;
  timeoutMs?: number;
}

const createErrorResponse = (
  requestId: string,
  code: string,
  message: string
): RemoteCommandResponse => ({
  type: 'command.response',
  requestId,
  success: false,
  error: {
    code,
    message
  }
});

export const createRemoteCommandBridge = ({
  getMainWindow,
  timeoutMs = REMOTE_COMMAND_TIMEOUT_MS
}: RemoteCommandBridgeOptions) => {
  const pendingRequests = new Map<string, PendingRemoteRequest>();

  const settleRequest = (requestId: string, response: RemoteCommandResponse): void => {
    const pending = pendingRequests.get(requestId);
    if (!pending) return;

    clearTimeout(pending.timeoutId);
    pendingRequests.delete(requestId);
    pending.resolve(response);
  };

  const dispatch = (request: RemoteCommandRequest): Promise<RemoteCommandResponse> => {
    const win = getMainWindow();

    if (!win || win.isDestroyed() || win.webContents.isDestroyed() || win.webContents.isLoading()) {
      return Promise.resolve(
        createErrorResponse(
          request.requestId,
          'RENDERER_UNAVAILABLE',
          'Desktop renderer is not ready to handle remote commands'
        )
      );
    }

    if (pendingRequests.has(request.requestId)) {
      return Promise.resolve(
        createErrorResponse(
          request.requestId,
          'DUPLICATE_REQUEST_ID',
          'A remote command with this requestId is already pending'
        )
      );
    }

    return new Promise<RemoteCommandResponse>((resolve) => {
      const timeoutId = setTimeout(() => {
        if (!pendingRequests.has(request.requestId)) return;

        pendingRequests.delete(request.requestId);
        resolve(
          createErrorResponse(
            request.requestId,
            'COMMAND_TIMEOUT',
            'Timed out waiting for desktop to execute the remote command'
          )
        );
      }, timeoutMs);

      pendingRequests.set(request.requestId, { resolve, timeoutId });

      try {
        win.webContents.send('remote-command-request', request);
      } catch (error) {
        console.error('[RemoteControl] Failed to dispatch command request to renderer:', error);
        settleRequest(
          request.requestId,
          createErrorResponse(
            request.requestId,
            'RENDERER_UNAVAILABLE',
            'Failed to send remote command to desktop renderer'
          )
        );
      }
    });
  };

  const handleResponse = (sender: WebContents, rawResponse: unknown): void => {
    const win = getMainWindow();
    if (!win || win.isDestroyed() || sender !== win.webContents) return;

    if (!isRemoteCommandResponse(rawResponse)) {
      console.warn('[RemoteControl] Invalid command response received from renderer');
      return;
    }

    settleRequest(rawResponse.requestId, rawResponse);
  };

  const rejectAll = (code: string, message: string): void => {
    const pendingEntries = Array.from(pendingRequests.entries());
    pendingRequests.clear();

    for (const [requestId, pending] of pendingEntries) {
      clearTimeout(pending.timeoutId);
      pending.resolve(createErrorResponse(requestId, code, message));
    }
  };

  return {
    dispatch,
    handleResponse,
    rejectAll
  };
};
