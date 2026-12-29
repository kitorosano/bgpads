import type {
  RemoteAuthChallenge,
  RemoteAuthRequest,
  RemoteAuthResult,
  RemoteCommand,
  RemoteCommandRequest,
  RemoteCommandResponse,
  RemoteState
} from './remote.js';
import {
  isRemoteAuthChallenge,
  isRemoteAuthRequest,
  isRemoteAuthResult,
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

export const parseRemoteAuthChallenge = (data: string): RemoteAuthChallenge | null => {
  try {
    const value: unknown = JSON.parse(data);

    return isRemoteAuthChallenge(value) ? value : null;
  } catch {
    return null;
  }
};

export const parseRemoteAuthRequest = (data: string): RemoteAuthRequest | null => {
  try {
    const value: unknown = JSON.parse(data);

    return isRemoteAuthRequest(value) ? value : null;
  } catch {
    return null;
  }
};

export const parseRemoteAuthResult = (data: string): RemoteAuthResult | null => {
  try {
    const value: unknown = JSON.parse(data);

    return isRemoteAuthResult(value) ? value : null;
  } catch {
    return null;
  }
};

export const serializeRemoteAuthChallenge = (challenge: RemoteAuthChallenge): string =>
  JSON.stringify(challenge);
export const serializeRemoteAuthRequest = (request: RemoteAuthRequest): string =>
  JSON.stringify(request);
export const serializeRemoteAuthResult = (result: RemoteAuthResult): string =>
  JSON.stringify(result);
