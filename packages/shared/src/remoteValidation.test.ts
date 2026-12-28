import { describe, expect, it } from 'vitest';
import { MAX_BPM, MAX_TRACK_VOLUME, MIN_BPM, MIN_TRACK_VOLUME } from './audio.js';
import type {
  RemoteCommand,
  RemoteCommandRequest,
  RemoteCommandResponse,
  RemoteState
} from './remote.js';
import {
  parseRemoteCommand,
  parseRemoteCommandRequest,
  parseRemoteCommandResponse,
  parseRemoteState,
  serializeRemoteCommand,
  serializeRemoteCommandRequest,
  serializeRemoteCommandResponse,
  serializeRemoteState
} from './remoteProtocol.js';
import {
  isRemoteCommand,
  isRemoteCommandRequest,
  isRemoteCommandResponse,
  isRemoteState
} from './remoteValidation.js';
import { TONAL_PAD_KEYS } from './tonalPad.js';

describe('isRemoteCommand', () => {
  const validTrack = {
    name: 'Piano',
    color: '#336699',
    volume: 1,
    bpm: 120
  };

  describe('invalid messages', () => {
    it.each([null, undefined, 123, 'track.play', true, [], {}, { type: 'unknown.command' }])(
      'should reject invalid message: %j',
      (value) => {
        expect(isRemoteCommand(value)).toBe(false);
      }
    );
  });

  describe('metronome.toggle', () => {
    it('should accept a valid command', () => {
      expect(isRemoteCommand({ type: 'metronome.toggle' })).toBe(true);
    });
  });

  describe('track.play', () => {
    it('should accept a non-empty trackId', () => {
      expect(
        isRemoteCommand({
          type: 'track.play',
          trackId: 'track-1'
        })
      ).toBe(true);
    });

    it.each(['', null, undefined, 123])('should reject invalid trackId: %j', (trackId) => {
      expect(isRemoteCommand({ type: 'track.play', trackId })).toBe(false);
    });
  });

  describe('track.stop', () => {
    it('should accept a valid command', () => {
      expect(isRemoteCommand({ type: 'track.stop' })).toBe(true);
    });
  });

  describe('track.update', () => {
    it('should accept valid track changes', () => {
      expect(
        isRemoteCommand({
          type: 'track.update',
          trackId: 'track-1',
          changes: validTrack
        })
      ).toBe(true);
    });

    it('should accept boundary values', () => {
      for (const [volume, bpm] of [
        [MIN_TRACK_VOLUME, MIN_BPM],
        [MAX_TRACK_VOLUME, MAX_BPM]
      ]) {
        expect(
          isRemoteCommand({
            type: 'track.update',
            trackId: 'track-1',
            changes: { ...validTrack, volume, bpm }
          })
        ).toBe(true);
      }
    });

    it.each([
      { volume: MIN_TRACK_VOLUME - 0.1 },
      { volume: MAX_TRACK_VOLUME + 0.1 },
      { volume: NaN },
      { volume: Infinity },
      { volume: '1' },
      { bpm: MIN_BPM - 1 },
      { bpm: MAX_BPM + 1 },
      { bpm: NaN },
      { bpm: Infinity },
      { bpm: '120' },
      { name: '' },
      { name: 123 },
      { color: 'red' },
      { color: '#FFF' },
      { color: '#GGGGGG' }
    ])('should reject invalid changes: %j', (changes) => {
      expect(
        isRemoteCommand({
          type: 'track.update',
          trackId: 'track-1',
          changes: { ...validTrack, ...changes }
        })
      ).toBe(false);
    });

    it.each([null, undefined, {}, [], 'invalid'])(
      'should reject invalid changes object: %j',
      (changes) => {
        expect(
          isRemoteCommand({
            type: 'track.update',
            trackId: 'track-1',
            changes
          })
        ).toBe(false);
      }
    );

    it.each(['', '   ', null, undefined, 123])(
      'should reject invalid trackId: %j',
      (trackId) => {
        expect(
          isRemoteCommand({
            type: 'track.update',
            trackId,
            changes: validTrack
          })
        ).toBe(false);
      }
    );

    it('should reject missing trackId', () => {
      expect(
        isRemoteCommand({
          type: 'track.update',
          changes: validTrack
        })
      ).toBe(false);
    });
  });

  describe('track.reorder', () => {
    it('should accept different track IDs', () => {
      expect(
        isRemoteCommand({
          type: 'track.reorder',
          sourceTrackId: 'track-1',
          targetTrackId: 'track-2'
        })
      ).toBe(true);
    });

    it.each([
      ['', 'track-2'],
      ['track-1', ''],
      ['track-1', 'track-1'],
      [null, 'track-2'],
      ['track-1', undefined]
    ])('should reject invalid reorder: %j -> %j', (sourceTrackId, targetTrackId) => {
      expect(
        isRemoteCommand({
          type: 'track.reorder',
          sourceTrackId,
          targetTrackId
        })
      ).toBe(false);
    });
  });

  describe('track.delete', () => {
    it('should accept a valid trackId', () => {
      expect(
        isRemoteCommand({
          type: 'track.delete',
          trackId: 'track-1'
        })
      ).toBe(true);
    });

    it.each(['', null, undefined, 123])('should reject invalid trackId: %j', (trackId) => {
      expect(isRemoteCommand({ type: 'track.delete', trackId })).toBe(false);
    });
  });

  describe('track.addTonal', () => {
    it.each([...TONAL_PAD_KEYS])('should accept tonal key %s', (key) => {
      expect(isRemoteCommand({ type: 'track.addTonal', key })).toBe(true);
    });

    it.each(['H', 'Db', '', 'c', null, 123])('should reject invalid tonal key: %j', (key) => {
      expect(isRemoteCommand({ type: 'track.addTonal', key })).toBe(false);
    });
  });
});

describe('isRemoteState', () => {
  const validTrack = {
    id: 'track-1',
    name: 'Piano',
    color: '#336699',
    volume: 1,
    bpm: 120
  };

  const validState: RemoteState = {
    tracks: [validTrack],
    playingTrackId: null,
    availableTonalKeys: [...TONAL_PAD_KEYS],
    fadingOutTrackId: null,
    fadeOutDuration: 0,
    fadeOutStartedAt: null,
    bpm: 120,
    metronomePlaying: false,
    currentBeat: 0,
    timeSignature: '4/4',
    beatAccents: [1, 0, 0, 0],
    playbackProgress: 0,
    currentTime: 0,
    duration: 0
  };

  describe('valid states', () => {
    it('should accept a complete state', () => {
      expect(isRemoteState(validState)).toBe(true);
    });

    it('should accept an empty track list', () => {
      expect(
        isRemoteState({
          ...validState,
          tracks: []
        })
      ).toBe(true);
    });

    it('should accept multiple tracks', () => {
      expect(
        isRemoteState({
          ...validState,
          tracks: [validTrack, { ...validTrack, id: 'track-2' }]
        })
      ).toBe(true);
    });

    it('should accept active playback and fade-out', () => {
      expect(
        isRemoteState({
          ...validState,
          playingTrackId: 'track-1',
          fadingOutTrackId: 'track-2',
          fadeOutDuration: 2000,
          fadeOutStartedAt: 123456789,
          playbackProgress: 0.5,
          currentTime: 30,
          duration: 60
        })
      ).toBe(true);
    });

    it('should accept decimal BPM values', () => {
      expect(
        isRemoteState({
          ...validState,
          bpm: 120.5,
          tracks: [{ ...validTrack, bpm: 120.5 }]
        })
      ).toBe(true);
    });

    it('should accept boundary BPM and volume values', () => {
      for (const [bpm, volume] of [
        [MIN_BPM, MIN_TRACK_VOLUME],
        [MAX_BPM, MAX_TRACK_VOLUME]
      ]) {
        expect(
          isRemoteState({
            ...validState,
            bpm,
            tracks: [{ ...validTrack, bpm, volume }]
          })
        ).toBe(true);
      }
    });

    it('should accept an empty list of tonal keys', () => {
      expect(
        isRemoteState({
          ...validState,
          availableTonalKeys: []
        })
      ).toBe(true);
    });

    it('should accept empty and non-negative integer beatAccents', () => {
      expect(
        isRemoteState({
          ...validState,
          beatAccents: []
        })
      ).toBe(true);

      expect(
        isRemoteState({
          ...validState,
          beatAccents: [0, 2]
        })
      ).toBe(true);
    });
  });

  describe('invalid root values', () => {
    it.each([null, undefined, 123, 'invalid', true, [], {}])(
      'should reject invalid root: %j',
      (value) => {
        expect(isRemoteState(value)).toBe(false);
      }
    );
  });

  describe('required properties', () => {
    it.each(Object.keys(validState))('should reject missing property: %s', (property) => {
      const state = { ...validState };
      delete (state as Record<string, unknown>)[property];

      expect(isRemoteState(state)).toBe(false);
    });
  });

  describe('tracks', () => {
    it.each([null, {}, 'invalid', 123])('should reject invalid tracks collection: %j', (tracks) => {
      expect(isRemoteState({ ...validState, tracks })).toBe(false);
    });

    it.each([null, {}, 'invalid', 123, []])('should reject invalid track: %j', (track) => {
      expect(
        isRemoteState({
          ...validState,
          tracks: [track]
        })
      ).toBe(false);
    });

    it.each([
      { id: '' },
      { id: null },
      { name: 123 },
      { color: null },
      { volume: MIN_TRACK_VOLUME - 0.1 },
      { volume: MAX_TRACK_VOLUME + 0.1 },
      { volume: NaN },
      { volume: Infinity },
      { volume: '1' },
      { bpm: MIN_BPM - 0.1 },
      { bpm: MAX_BPM + 0.1 },
      { bpm: NaN },
      { bpm: Infinity },
      { bpm: '120' }
    ])('should reject invalid track field: %j', (changes) => {
      expect(
        isRemoteState({
          ...validState,
          tracks: [{ ...validTrack, ...changes }]
        })
      ).toBe(false);
    });
  });

  describe('tonal keys', () => {
    it('should accept all supported tonal keys', () => {
      expect(
        isRemoteState({
          ...validState,
          availableTonalKeys: [...TONAL_PAD_KEYS]
        })
      ).toBe(true);
    });

    it.each([['H'], ['Db'], ['c'], [123], [null]])(
      'should reject invalid tonal keys: %j',
      (keys) => {
        expect(
          isRemoteState({
            ...validState,
            availableTonalKeys: keys
          })
        ).toBe(false);
      }
    );

    it('should reject a non-array tonal key collection', () => {
      expect(
        isRemoteState({
          ...validState,
          availableTonalKeys: 'C'
        })
      ).toBe(false);
    });
  });

  describe('playback and metronome', () => {
    it.each([
      { playingTrackId: 123 },
      { fadingOutTrackId: false },
      { fadeOutDuration: NaN },
      { fadeOutDuration: Infinity },
      { fadeOutStartedAt: '123' },
      { bpm: MIN_BPM - 1 },
      { bpm: MAX_BPM + 1 },
      { bpm: NaN },
      { metronomePlaying: 'true' },
      { currentBeat: 1.5 },
      { currentBeat: '1' },
      { timeSignature: 4 },
      { beatAccents: '1,0,0,0' },
      { beatAccents: [1, 0.5, 0, 0] },
      { beatAccents: [-1] },
      { beatAccents: [NaN] },
      { beatAccents: [Infinity] },
      { beatAccents: ['0'] },
      { playbackProgress: NaN },
      { currentTime: Infinity },
      { duration: '60' }
    ])('should reject invalid state field: %j', (changes) => {
      expect(
        isRemoteState({
          ...validState,
          ...changes
        })
      ).toBe(false);
    });
  });
});

describe('isRemoteCommandRequest', () => {
  const validCommand: RemoteCommand = {
    type: 'track.play',
    trackId: 'track-1'
  };

  it('should accept valid command requests', () => {
    const requests: RemoteCommandRequest[] = [
      {
        type: 'command.request',
        requestId: 'req-1',
        command: validCommand
      },
      {
        type: 'command.request',
        requestId: 'req-2',
        command: { type: 'metronome.toggle' }
      },
      {
        type: 'command.request',
        requestId: 'req-3',
        command: {
          type: 'track.update',
          trackId: 'track-1',
          changes: {
            name: 'Pad C',
            color: '#112233',
            volume: 1,
            bpm: 120
          }
        }
      }
    ];

    for (const request of requests) {
      expect(isRemoteCommandRequest(request)).toBe(true);
    }
  });

  it.each([null, undefined, 123, 'command.request', true, [], {}])(
    'should reject invalid root value: %j',
    (value) => {
      expect(isRemoteCommandRequest(value)).toBe(false);
    }
  );

  it.each([undefined, '', 'command.response', 'track.play', 123])(
    'should reject invalid type: %j',
    (type) => {
      expect(
        isRemoteCommandRequest({
          type,
          requestId: 'req-1',
          command: validCommand
        })
      ).toBe(false);
    }
  );

  it.each([undefined, null, '', '   ', 123, {}])(
    'should reject invalid requestId: %j',
    (requestId) => {
      expect(
        isRemoteCommandRequest({
          type: 'command.request',
          requestId,
          command: validCommand
        })
      ).toBe(false);
    }
  );

  it.each([
    undefined,
    null,
    {},
    [],
    { type: 'unknown' },
    { type: 'track.play', trackId: '' }
  ])('should reject invalid command: %j', (command) => {
    expect(
      isRemoteCommandRequest({
        type: 'command.request',
        requestId: 'req-1',
        command
      })
    ).toBe(false);
  });
});

describe('isRemoteCommandResponse', () => {
  it('should accept a valid success response', () => {
    const response: RemoteCommandResponse = {
      type: 'command.response',
      requestId: 'req-1',
      success: true
    };

    expect(isRemoteCommandResponse(response)).toBe(true);
  });

  it('should accept a valid error response', () => {
    const response: RemoteCommandResponse = {
      type: 'command.response',
      requestId: 'req-1',
      success: false,
      error: {
        code: 'TRACK_NOT_FOUND',
        message: 'Track not found'
      }
    };

    expect(isRemoteCommandResponse(response)).toBe(true);
  });

  it.each([null, undefined, 123, 'command.response', true, [], {}])(
    'should reject invalid root value: %j',
    (value) => {
      expect(isRemoteCommandResponse(value)).toBe(false);
    }
  );

  it.each([undefined, '', 'command.request', 123])('should reject invalid type: %j', (type) => {
    expect(
      isRemoteCommandResponse({
        type,
        requestId: 'req-1',
        success: true
      })
    ).toBe(false);
  });

  it.each([undefined, null, '', '   ', 123, {}])(
    'should reject invalid requestId: %j',
    (requestId) => {
      expect(
        isRemoteCommandResponse({
          type: 'command.response',
          requestId,
          success: true
        })
      ).toBe(false);
    }
  );

  it.each([undefined, null, 'true', 1, 0, {}])(
    'should reject invalid success flag: %j',
    (success) => {
      expect(
        isRemoteCommandResponse({
          type: 'command.response',
          requestId: 'req-1',
          success
        })
      ).toBe(false);
    }
  );

  it.each([undefined, null, [], 'error', 123, {}])(
    'should reject error response with invalid error object: %j',
    (error) => {
      expect(
        isRemoteCommandResponse({
          type: 'command.response',
          requestId: 'req-1',
          success: false,
          error
        })
      ).toBe(false);
    }
  );

  it.each([
    { code: '', message: 'Failed' },
    { code: '   ', message: 'Failed' },
    { code: null, message: 'Failed' },
    { code: 123, message: 'Failed' },
    { code: 'ERR', message: '' },
    { code: 'ERR', message: '   ' },
    { code: 'ERR', message: null },
    { code: 'ERR', message: 123 }
  ])('should reject error response with invalid error fields: %j', (error) => {
    expect(
      isRemoteCommandResponse({
        type: 'command.response',
        requestId: 'req-1',
        success: false,
        error
      })
    ).toBe(false);
  });
});

describe('remoteProtocol', () => {
  const validCommand: RemoteCommand = {
    type: 'track.play',
    trackId: 'track-1'
  };

  const validState: RemoteState = {
    tracks: [
      {
        id: 'track-1',
        name: 'Piano',
        color: '#336699',
        volume: 1,
        bpm: 120
      }
    ],
    playingTrackId: null,
    availableTonalKeys: [...TONAL_PAD_KEYS],
    fadingOutTrackId: null,
    fadeOutDuration: 0,
    fadeOutStartedAt: null,
    bpm: 120,
    metronomePlaying: false,
    currentBeat: 0,
    timeSignature: '4/4',
    beatAccents: [0],
    playbackProgress: 0,
    currentTime: 0,
    duration: 0
  };

  const validRequest: RemoteCommandRequest = {
    type: 'command.request',
    requestId: 'req-1',
    command: validCommand
  };

  const validSuccessResponse: RemoteCommandResponse = {
    type: 'command.response',
    requestId: 'req-1',
    success: true
  };

  const validErrorResponse: RemoteCommandResponse = {
    type: 'command.response',
    requestId: 'req-1',
    success: false,
    error: {
      code: 'COMMAND_FAILED',
      message: 'Something went wrong'
    }
  };

  describe('command serialize/parse', () => {
    it('should serialize and parse a valid command', () => {
      const serialized = serializeRemoteCommand(validCommand);
      expect(parseRemoteCommand(serialized)).toEqual(validCommand);
    });

    it('should return null for malformed JSON or invalid command payloads', () => {
      expect(parseRemoteCommand('{invalid-json')).toBeNull();
      expect(parseRemoteCommand(JSON.stringify({ type: 'unknown' }))).toBeNull();
      expect(parseRemoteCommand(JSON.stringify({ type: 'track.play', trackId: '' }))).toBeNull();
    });
  });

  describe('state serialize/parse', () => {
    it('should serialize and parse a valid state', () => {
      const serialized = serializeRemoteState(validState);
      expect(parseRemoteState(serialized)).toEqual(validState);
    });

    it('should return null for malformed JSON or invalid state payloads', () => {
      expect(parseRemoteState('{invalid-json')).toBeNull();
      expect(parseRemoteState(JSON.stringify({}))).toBeNull();
      expect(
        parseRemoteState(JSON.stringify({ ...validState, beatAccents: [0.5] }))
      ).toBeNull();
    });
  });

  describe('command request serialize/parse', () => {
    it('should serialize and parse a valid command request', () => {
      const serialized = serializeRemoteCommandRequest(validRequest);
      expect(parseRemoteCommandRequest(serialized)).toEqual(validRequest);
    });

    it('should return null for malformed JSON or invalid request payloads', () => {
      expect(parseRemoteCommandRequest('{invalid-json')).toBeNull();
      expect(
        parseRemoteCommandRequest(JSON.stringify({ ...validRequest, requestId: '   ' }))
      ).toBeNull();
      expect(parseRemoteCommandRequest(JSON.stringify(validCommand))).toBeNull();
    });
  });

  describe('command response serialize/parse', () => {
    it('should serialize and parse valid success and error responses', () => {
      expect(
        parseRemoteCommandResponse(serializeRemoteCommandResponse(validSuccessResponse))
      ).toEqual(validSuccessResponse);
      expect(
        parseRemoteCommandResponse(serializeRemoteCommandResponse(validErrorResponse))
      ).toEqual(validErrorResponse);
    });

    it('should return null for malformed JSON or invalid response payloads', () => {
      expect(parseRemoteCommandResponse('{invalid-json')).toBeNull();
      expect(
        parseRemoteCommandResponse(
          JSON.stringify({
            type: 'command.response',
            requestId: 'req-1',
            success: false,
            error: { code: '', message: 'Missing code' }
          })
        )
      ).toBeNull();
      expect(parseRemoteCommandResponse(JSON.stringify(validRequest))).toBeNull();
    });
  });
});
