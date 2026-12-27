import type {
  RemoteCommand,
  RemoteCommandRequest,
  RemoteCommandResponse,
  RemoteState
} from './remote.js';
import {
  isRemoteCommand,
  isRemoteCommandRequest,
  isRemoteCommandResponse,
  isRemoteState
} from './remoteValidation.js';

export const parseRemoteCommand = (data: string): RemoteCommand | null => {
  try {
    const value: unknown = JSON.parse(data);
    return isRemoteCommand(value) ? value : null;
  } catch {
    return null;
  }
};
export const parseRemoteState = (data: string): RemoteState | null => {
  try {
    const value: unknown = JSON.parse(data);
    return isRemoteState(value) ? value : null;
  } catch {
    return null;
  }
};

export const serializeRemoteCommand = (command: RemoteCommand): string => JSON.stringify(command);
export const serializeRemoteState = (state: RemoteState): string => JSON.stringify(state);

export const parseRemoteCommandRequest = (data: string): RemoteCommandRequest | null => {
  try {
    const value: unknown = JSON.parse(data);

    return isRemoteCommandRequest(value) ? value : null;
  } catch {
    return null;
  }
};
export const parseRemoteCommandResponse = (data: string): RemoteCommandResponse | null => {
  try {
    const value: unknown = JSON.parse(data);

    return isRemoteCommandResponse(value) ? value : null;
  } catch {
    return null;
  }
};

export const serializeRemoteCommandRequest = (request: RemoteCommandRequest): string =>
  JSON.stringify(request);
export const serializeRemoteCommandResponse = (response: RemoteCommandResponse): string =>
  JSON.stringify(response);
