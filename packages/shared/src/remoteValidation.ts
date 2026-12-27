import type { RemoteCommand, RemoteCommandRequest, RemoteCommandResponse } from './remote.js';
import {
  isValidBpm,
  isValidColor,
  isValidNumber,
  isValidObject,
  isValidText,
  isValidTonalKey,
  isValidTrack,
  isValidVolume
} from './validation.js';

import type { RemoteState } from './remote.js';

export const isRemoteState = (state: unknown): state is RemoteState => {
  if (!isValidObject(state)) return false;

  // TODO: refactor this ?
  return (
    Array.isArray(state.tracks) &&
    state.tracks.every(isValidTrack) &&
    (state.playingTrackId === null || typeof state.playingTrackId === 'string') &&
    Array.isArray(state.availableTonalKeys) &&
    state.availableTonalKeys.every(isValidTonalKey) &&
    (state.fadingOutTrackId === null || typeof state.fadingOutTrackId === 'string') &&
    isValidNumber(state.fadeOutDuration) &&
    (state.fadeOutStartedAt === null || isValidNumber(state.fadeOutStartedAt)) &&
    isValidBpm(state.bpm) &&
    typeof state.metronomePlaying === 'boolean' &&
    Number.isInteger(state.currentBeat) &&
    typeof state.timeSignature === 'string' &&
    Array.isArray(state.beatAccents) &&
    state.beatAccents.every(isValidNumber) &&
    isValidNumber(state.playbackProgress) &&
    isValidNumber(state.currentTime) &&
    isValidNumber(state.duration)
  );
};

export const isRemoteCommand = (command: unknown): command is RemoteCommand => {
  if (!isValidObject(command)) return false;

  switch (command.type) {
    case 'metronome.toggle':
      return true;

    case 'track.play':
      return isValidText(command.trackId);

    case 'track.stop':
      return true;

    case 'track.update': {
      if (
        typeof command.trackId !== 'string' ||
        typeof command.changes !== 'object' ||
        command.changes === null
      ) {
        return false;
      }

      const changes = command.changes as Record<string, unknown>;

      return (
        isValidText(changes.name) &&
        isValidColor(changes.color) &&
        isValidVolume(changes.volume) &&
        isValidBpm(changes.bpm)
      );
    }

    case 'track.reorder':
      return (
        isValidText(command.sourceTrackId) &&
        isValidText(command.targetTrackId) &&
        command.sourceTrackId !== command.targetTrackId
      );

    case 'track.delete':
      return isValidText(command.trackId);

    case 'track.addTonal':
      return isValidTonalKey(command.key);

    default:
      return false;
  }
};

export const isRemoteCommandRequest = (request: unknown): request is RemoteCommandRequest => {
  if (!isValidObject(request)) return false;

  return (
    request.type === 'command.request' &&
    typeof request.requestId === 'string' &&
    request.requestId.trim().length > 0 &&
    isRemoteCommand(request.command)
  );
};

export const isRemoteCommandResponse = (response: unknown): response is RemoteCommandResponse => {
  if (!isValidObject(response)) return false;

  if (
    response.type !== 'command.response' ||
    typeof response.requestId !== 'string' ||
    response.requestId.trim().length === 0
  ) {
    return false;
  }

  if (response.success === true) return true;
  if (response.success !== false) return false;

  if (
    typeof response.error !== 'object' ||
    response.error === null ||
    Array.isArray(response.error)
  ) {
    return false;
  }

  const error = response.error as Record<string, unknown>;

  return (
    typeof error.code === 'string' &&
    error.code.trim().length > 0 &&
    typeof error.message === 'string' &&
    error.message.trim().length > 0
  );
};
