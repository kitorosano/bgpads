import {
  isValidBeatAccentLevels,
  isValidGrouping,
  isValidMetronomeVolume,
  isValidPulseMode,
  isValidSubdivision,
  isValidTimeSignature,
  parseTimeSignature
} from './metronome.js';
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
  isValidBeatAccents,
  isValidBpm,
  isValidColor,
  isValidNumber,
  isValidObject,
  isValidText,
  isValidTonalKey,
  isValidTrack,
  isValidVolume
} from './validation.js';

export const isRemoteState = (state: unknown): state is RemoteState => {
  if (!isValidObject(state)) return false;
  if (!isValidTimeSignature(state.timeSignature)) return false;

  const parsedMeter = parseTimeSignature(state.timeSignature);

  return (
    Array.isArray(state.tracks) &&
    state.tracks.every(isValidTrack) &&
    (state.playingTrackId === null || typeof state.playingTrackId === 'string') &&
    (state.loadingTrackIds === undefined ||
      (Array.isArray(state.loadingTrackIds) && state.loadingTrackIds.every(isValidText))) &&
    Array.isArray(state.availableTonalKeys) &&
    state.availableTonalKeys.every(isValidTonalKey) &&
    (state.fadingOutTrackId === null || typeof state.fadingOutTrackId === 'string') &&
    isValidNumber(state.fadeOutDuration) &&
    (state.fadeOutStartedAt === null || isValidNumber(state.fadeOutStartedAt)) &&
    isValidBpm(state.bpm) &&
    typeof state.metronomePlaying === 'boolean' &&
    isValidMetronomeVolume(state.metronomeVolume) &&
    Number.isInteger(state.currentBeat) &&
    isValidBeatAccents(state.beatAccents) &&
    isValidBeatAccentLevels(state.beatAccentLevels, parsedMeter.numerator) &&
    isValidSubdivision(state.metronomeSubdivision) &&
    isValidPulseMode(state.metronomePulseMode) &&
    isValidGrouping(state.metronomeGrouping, parsedMeter.numerator) &&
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

    case 'metronome.setBpm':
      return isValidBpm(command.bpm);

    case 'metronome.setTimeSignature': {
      if (!isValidTimeSignature(command.timeSignature)) {
        return false;
      }

      if (command.grouping === undefined) {
        return true;
      }

      const parsedMeter = parseTimeSignature(command.timeSignature);
      return isValidGrouping(command.grouping, parsedMeter.numerator);
    }

    case 'metronome.setBeatAccentLevels':
      return isValidBeatAccentLevels(command.beatAccentLevels);

    case 'metronome.setSubdivision':
      return isValidSubdivision(command.subdivision);

    case 'metronome.setPulseMode':
      return isValidPulseMode(command.pulseMode);

    case 'metronome.setVolume':
      return isValidMetronomeVolume(command.volume);

    case 'track.play':
      return isValidText(command.trackId);

    case 'track.stop':
      return true;

    case 'track.update': {
      if (!isValidText(command.trackId) || !isValidObject(command.changes)) {
        return false;
      }

      const { changes } = command;

      return (
        isValidText(changes.name) &&
        isValidColor(changes.color) &&
        isValidVolume(changes.volume) &&
        isValidBpm(changes.bpm) &&
        (changes.timeSignature === undefined || isValidTimeSignature(changes.timeSignature))
      );
    }

    case 'track.setVolume':
      return isValidText(command.trackId) && isValidVolume(command.volume);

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
    isValidText(request.requestId) &&
    isRemoteCommand(request.command)
  );
};

export const isRemoteCommandResponse = (response: unknown): response is RemoteCommandResponse => {
  if (!isValidObject(response)) return false;

  if (response.type !== 'command.response' || !isValidText(response.requestId)) {
    return false;
  }

  if (response.success === true) return true;
  if (response.success !== false) return false;

  if (!isValidObject(response.error)) {
    return false;
  }

  return isValidText(response.error.code) && isValidText(response.error.message);
};

export const isRemoteAuthChallenge = (
  challenge: unknown
): challenge is RemoteAuthChallenge => {
  if (!isValidObject(challenge)) return false;

  return challenge.type === 'auth.required';
};

export const isRemoteAuthRequest = (request: unknown): request is RemoteAuthRequest => {
  if (!isValidObject(request)) return false;

  return request.type === 'auth.pin' && isValidText(request.pin);
};

export const isRemoteAuthResult = (result: unknown): result is RemoteAuthResult => {
  if (!isValidObject(result)) return false;

  if (result.type !== 'auth.result') {
    return false;
  }

  if (result.success === true) return true;
  if (result.success !== false) return false;

  if (!isValidObject(result.error)) {
    return false;
  }

  return isValidText(result.error.code) && isValidText(result.error.message);
};
