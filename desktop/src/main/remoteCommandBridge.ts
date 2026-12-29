import {
  isRemoteCommandResponse,
  type RemoteCommandRequest,
  type RemoteCommandResponse
} from '@bgpads/shared';
import { randomUUID } from 'crypto';
import type { BrowserWindow, WebContents } from 'electron';
import { REMOTE_COMMAND_TIMEOUT_MS } from '../constants';

interface PendingRemoteRequest {
  originalRequestId: string;
  dedupeKey: string;
  resolve: (response: RemoteCommandResponse) => void;
  timeoutId: NodeJS.Timeout;
}

interface RemoteCommandBridgeOptions {
  getMainWindow: () => BrowserWindow | null;
  timeoutMs?: number;
}

export interface DispatchOptions {
  scopeKey?: string;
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
  const activeDedupeKeys = new Set<string>();

  const settleRequest = (bridgeRequestId: string, response: RemoteCommandResponse): void => {
    const pending = pendingRequests.get(bridgeRequestId);
    if (!pending) return;

    clearTimeout(pending.timeoutId);
    pendingRequests.delete(bridgeRequestId);
    activeDedupeKeys.delete(pending.dedupeKey);

    pending.resolve({
      ...response,
      requestId: pending.originalRequestId
    });
  };

  const dispatch = (
    request: RemoteCommandRequest,
    options?: DispatchOptions
  ): Promise<RemoteCommandResponse> => {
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

    const scopeKey = options?.scopeKey?.trim();
    const dedupeKey = scopeKey ? `${scopeKey}\0${request.requestId}` : `raw\0${request.requestId}`;

    if (activeDedupeKeys.has(dedupeKey)) {
      return Promise.resolve(
        createErrorResponse(
          request.requestId,
          'DUPLICATE_REQUEST_ID',
          'A remote command with this requestId is already pending'
        )
      );
    }

    const bridgeRequestId = scopeKey ? randomUUID() : `bridge-${randomUUID()}`;
    const bridgedRequest: RemoteCommandRequest = {
      ...request,
      requestId: bridgeRequestId
    };

    return new Promise<RemoteCommandResponse>((resolve) => {
      const timeoutId = setTimeout(() => {
        const pending = pendingRequests.get(bridgeRequestId);
        if (!pending) return;

        pendingRequests.delete(bridgeRequestId);
        activeDedupeKeys.delete(pending.dedupeKey);
        resolve(
          createErrorResponse(
            pending.originalRequestId,
            'COMMAND_TIMEOUT',
            'Timed out waiting for desktop to execute the remote command'
          )
        );
      }, timeoutMs);

      pendingRequests.set(bridgeRequestId, {
        originalRequestId: request.requestId,
        dedupeKey,
        resolve,
        timeoutId
      });
      activeDedupeKeys.add(dedupeKey);

      try {
        win.webContents.send('remote-command-request', bridgedRequest);
      } catch (error) {
        console.error('[RemoteControl] Failed to dispatch command request to renderer:', error);
        settleRequest(
          bridgeRequestId,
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
    const pendingEntries = Array.from(pendingRequests.values());
    pendingRequests.clear();
    activeDedupeKeys.clear();

    for (const pending of pendingEntries) {
      clearTimeout(pending.timeoutId);
      pending.resolve(createErrorResponse(pending.originalRequestId, code, message));
    }
  };

  return {
    dispatch,
    handleResponse,
    rejectAll
  };
};
