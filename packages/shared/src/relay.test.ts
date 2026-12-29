import { describe, expect, it } from 'vitest';
import {
  formatRelayPairingCode,
  getUtf8ByteLength,
  isRelayDesktopToRelayMessage,
  isRelayErrorPayload,
  isRelayMobileToRelayMessage,
  isRelayToDesktopMessage,
  isRelayToMobileMessage,
  isValidRelayPairingCode,
  isWithinRelayPayloadLimit,
  parseRelayDesktopToRelayMessage,
  parseRelayMobileToRelayMessage,
  parseRelayToDesktopMessage,
  parseRelayToMobileMessage,
  RELAY_CLOSE_CODES,
  RELAY_DEFAULT_REMOTE_APP_URL,
  RELAY_DEFAULT_URL,
  RELAY_HEARTBEAT_INTERVAL_MS,
  RELAY_HEARTBEAT_TIMEOUT_MS,
  RELAY_MAX_PAYLOAD_BYTES,
  RELAY_PAIRING_CODE_ALPHABET,
  RELAY_PAIRING_CODE_LENGTH,
  RELAY_PAIRING_CODE_TTL_MS,
  serializeRelayDesktopToRelayMessage,
  serializeRelayMobileToRelayMessage,
  serializeRelayToDesktopMessage,
  serializeRelayToMobileMessage
} from './relay.js';
import type {
  RelayDesktopToRelayMessage,
  RelayMobileToRelayMessage,
  RelayToDesktopMessage,
  RelayToMobileMessage
} from './relay.js';
import type {
  RemoteClientInfo,
  RemoteCommandRequest,
  RemoteCommandResponse,
  RemoteState,
  RemoteTransportType
} from './remote.js';
import { TONAL_PAD_KEYS } from './tonalPad.js';

const validState: RemoteState = {
  tracks: [
    {
      id: 'track-1',
      name: 'Piano',
      color: '#336699',
      volume: 1,
      bpm: 120,
      timeSignature: '4/4'
    }
  ],
  playingTrackId: null,
  availableTonalKeys: [...TONAL_PAD_KEYS],
  fadingOutTrackId: null,
  fadeOutDuration: 0,
  fadeOutStartedAt: null,
  bpm: 120,
  metronomePlaying: false,
  metronomeVolume: 0.5,
  currentBeat: 0,
  timeSignature: '4/4',
  beatAccents: [0, 2],
  beatAccentLevels: [3, 1, 2, 1],
  metronomeSubdivision: 1,
  metronomePulseMode: 'auto',
  metronomeGrouping: [2, 2],
  playbackProgress: 0,
  currentTime: 0,
  duration: 0
};

const validCommandRequest: RemoteCommandRequest = {
  type: 'command.request',
  requestId: 'req-1',
  command: { type: 'track.play', trackId: 'track-1' }
};

const validCommandSuccess: RemoteCommandResponse = {
  type: 'command.response',
  requestId: 'req-1',
  success: true
};

const validCommandError: RemoteCommandResponse = {
  type: 'command.response',
  requestId: 'req-1',
  success: false,
  error: { code: 'TRACK_NOT_FOUND', message: 'Track not found' }
};

const validError = {
  code: 'PAIR_EXPIRED',
  message: 'Pairing code expired'
};

const validCode = '482913';

describe('relay constants & transport type', () => {
  it('exports expected constants and close codes', () => {
    expect(RELAY_DEFAULT_URL).toBe('wss://relay.kebu.dev');
    expect(RELAY_DEFAULT_REMOTE_APP_URL).toBe('https://bgpads.kebu.dev');
    expect(RELAY_PAIRING_CODE_TTL_MS).toBe(120_000);
    expect(RELAY_MAX_PAYLOAD_BYTES).toBe(65_536);
    expect(RELAY_HEARTBEAT_INTERVAL_MS).toBe(25_000);
    expect(RELAY_HEARTBEAT_TIMEOUT_MS).toBe(10_000);
    expect(RELAY_PAIRING_CODE_LENGTH).toBe(6);
    expect(RELAY_PAIRING_CODE_ALPHABET).toBe('0123456789');
    expect(RELAY_CLOSE_CODES).toEqual({
      SESSION_REVOKED: 4001,
      AUTH_FAILED: 4002,
      DESKTOP_DISCONNECTED: 4003,
      RATE_LIMITED: 4004,
      PROTOCOL_ERROR: 4005,
      SERVER_RESTARTING: 4006
    });
  });

  it('keeps RemoteClientInfo backward compatible with optional transport', () => {
    const localTransport: RemoteTransportType = 'local';
    const relayTransport: RemoteTransportType = 'relay';
    const legacyClient: RemoteClientInfo = {
      id: 'c-1',
      address: '192.168.1.10',
      userAgent: 'Safari',
      connectedAt: 1000,
      authenticated: true
    };
    const typedLocalClient: RemoteClientInfo = { ...legacyClient, transport: localTransport };
    const typedRelayClient: RemoteClientInfo = { ...legacyClient, transport: relayTransport };

    expect(legacyClient.transport).toBeUndefined();
    expect(typedLocalClient.transport).toBe('local');
    expect(typedRelayClient.transport).toBe('relay');
  });
});

describe('relay helpers', () => {
  it('validates pairing codes against 6 numeric digits and formats them for display', () => {
    expect(isValidRelayPairingCode('482913')).toBe(true);
    expect(isValidRelayPairingCode('000000')).toBe(true);
    expect(isValidRelayPairingCode('999999')).toBe(true);

    expect(isValidRelayPairingCode('12345')).toBe(false);
    expect(isValidRelayPairingCode('1234567')).toBe(false);
    expect(isValidRelayPairingCode('ABCDEF')).toBe(false);
    expect(isValidRelayPairingCode('482 913')).toBe(false);
    expect(isValidRelayPairingCode('2345ABCD')).toBe(false);
    expect(isValidRelayPairingCode('')).toBe(false);
    expect(isValidRelayPairingCode(null)).toBe(false);
    expect(isValidRelayPairingCode(482913)).toBe(false);

    expect(formatRelayPairingCode('482913')).toBe('482 913');
    expect(formatRelayPairingCode('000000')).toBe('000 000');
    expect(formatRelayPairingCode('1234')).toBe('1234');
  });

  it('computes UTF-8 byte lengths accurately including multibyte chars', () => {
    expect(getUtf8ByteLength('abc')).toBe(3);
    expect(getUtf8ByteLength('áé')).toBe(4);
    expect(getUtf8ByteLength('♪')).toBe(3);
    expect(getUtf8ByteLength('🎵')).toBe(4);
  });

  it('enforces payload byte limit', () => {
    expect(isWithinRelayPayloadLimit('a'.repeat(RELAY_MAX_PAYLOAD_BYTES))).toBe(true);
    expect(isWithinRelayPayloadLimit('a'.repeat(RELAY_MAX_PAYLOAD_BYTES + 1))).toBe(false);
    expect(isWithinRelayPayloadLimit('é'.repeat(RELAY_MAX_PAYLOAD_BYTES / 2))).toBe(true);
    expect(isWithinRelayPayloadLimit('é'.repeat(RELAY_MAX_PAYLOAD_BYTES / 2 + 1))).toBe(false);
  });

  it('validates relay error payloads strictly', () => {
    expect(isRelayErrorPayload(validError)).toBe(true);
    expect(isRelayErrorPayload({ ...validError, extra: true })).toBe(false);
    expect(isRelayErrorPayload({ code: '', message: 'msg' })).toBe(false);
    expect(isRelayErrorPayload({ code: 'ERR', message: '   ' })).toBe(false);
    expect(isRelayErrorPayload({ code: 'ERR' })).toBe(false);
    expect(isRelayErrorPayload(null)).toBe(false);
  });
});

describe('Desktop -> Relay messages', () => {
  const validMessages: RelayDesktopToRelayMessage[] = [
    { type: 'relay.desktop.auth' },
    {
      type: 'relay.desktop.auth',
      token: 'secret-token',
      desktopName: 'Main Rig',
      version: '4.0.0'
    },
    { type: 'relay.pair.request' },
    { type: 'relay.session.revoke', sessionId: 'sess-1' },
    { type: 'relay.state', state: validState },
    { type: 'relay.state', state: validState, sessionId: 'sess-1' },
    { type: 'relay.command.response', sessionId: 'sess-1', response: validCommandSuccess },
    { type: 'relay.command.response', sessionId: 'sess-1', response: validCommandError },
    { type: 'relay.ping', ts: 0 },
    { type: 'relay.pong', ts: 1700000000000 }
  ];

  it.each(validMessages)('accepts and round-trips valid message: $type', (msg) => {
    expect(isRelayDesktopToRelayMessage(msg)).toBe(true);
    expect(parseRelayDesktopToRelayMessage(serializeRelayDesktopToRelayMessage(msg))).toEqual(msg);
  });

  it.each([
    null,
    undefined,
    123,
    'relay.ping',
    [],
    {},
    { type: 'relay.unknown' },
    { type: 'relay.pair.claim', code: validCode },
    { type: 'relay.desktop.auth', token: '' },
    { type: 'relay.desktop.auth', desktopName: '   ' },
    { type: 'relay.desktop.auth', version: 1 },
    { type: 'relay.desktop.auth', extra: 'nope' },
    { type: 'relay.pair.request', code: validCode },
    { type: 'relay.session.revoke' },
    { type: 'relay.session.revoke', sessionId: '' },
    { type: 'relay.state' },
    { type: 'relay.state', state: { broken: true } },
    { type: 'relay.state', state: validState, sessionId: '   ' },
    { type: 'relay.command.response', response: validCommandSuccess },
    { type: 'relay.command.response', sessionId: '', response: validCommandSuccess },
    { type: 'relay.command.response', sessionId: 'sess-1', response: validCommandRequest },
    { type: 'relay.ping' },
    { type: 'relay.ping', ts: -1 },
    { type: 'relay.ping', ts: NaN },
    { type: 'relay.ping', ts: '123' },
    { type: 'relay.pong', ts: Infinity },
    { type: 'relay.pong', ts: 1, extra: true }
  ])('rejects invalid Desktop -> Relay payload: %j', (payload) => {
    expect(isRelayDesktopToRelayMessage(payload)).toBe(false);
  });

  it('returns null for malformed JSON and oversized payloads', () => {
    expect(parseRelayDesktopToRelayMessage('{bad-json')).toBeNull();
    expect(parseRelayDesktopToRelayMessage('{"type":"relay.unknown"}')).toBeNull();
    const oversized = JSON.stringify({
      type: 'relay.desktop.auth',
      token: 'x'.repeat(RELAY_MAX_PAYLOAD_BYTES)
    });
    expect(parseRelayDesktopToRelayMessage(oversized)).toBeNull();
  });
});

describe('Relay -> Desktop messages', () => {
  const validMessages: RelayToDesktopMessage[] = [
    { type: 'relay.desktop.auth.ok', desktopId: 'desk-1' },
    { type: 'relay.desktop.auth.error', error: validError },
    { type: 'relay.pair.code', code: validCode, expiresAt: 1700000120000 },
    { type: 'relay.pair.error', error: validError },
    {
      type: 'relay.session.connected',
      sessionId: 'sess-1',
      userAgent: 'Mobile Safari',
      connectedAt: 1700000000000
    },
    { type: 'relay.session.disconnected', sessionId: 'sess-1' },
    { type: 'relay.session.disconnected', sessionId: 'sess-1', reason: 'Client closed' },
    { type: 'relay.command.request', sessionId: 'sess-1', request: validCommandRequest },
    { type: 'relay.error', error: validError },
    { type: 'relay.ping', ts: 100 },
    { type: 'relay.pong', ts: 101 }
  ];

  it.each(validMessages)('accepts and round-trips valid message: $type', (msg) => {
    expect(isRelayToDesktopMessage(msg)).toBe(true);
    expect(parseRelayToDesktopMessage(serializeRelayToDesktopMessage(msg))).toEqual(msg);
  });

  it.each([
    null,
    undefined,
    [],
    {},
    { type: 'relay.unknown' },
    { type: 'relay.pair.ok', sessionId: 's1', sessionToken: 't1' },
    { type: 'relay.desktop.auth.ok' },
    { type: 'relay.desktop.auth.ok', desktopId: '' },
    { type: 'relay.desktop.auth.error', error: { code: 'ERR' } },
    { type: 'relay.pair.code', code: 'INVALID!', expiresAt: 1000 },
    { type: 'relay.pair.code', code: validCode, expiresAt: -1 },
    { type: 'relay.pair.code', code: validCode },
    { type: 'relay.pair.error', error: 'fail' },
    { type: 'relay.session.connected', sessionId: 'sess-1', connectedAt: 1000 },
    { type: 'relay.session.connected', sessionId: 'sess-1', userAgent: '', connectedAt: 1000 },
    { type: 'relay.session.connected', sessionId: 'sess-1', userAgent: 'UA', connectedAt: -5 },
    { type: 'relay.session.disconnected', reason: 'gone' },
    { type: 'relay.session.disconnected', sessionId: 'sess-1', reason: '' },
    { type: 'relay.command.request', request: validCommandRequest },
    { type: 'relay.command.request', sessionId: 'sess-1', request: { type: 'invalid' } },
    { type: 'relay.error' },
    { type: 'relay.ping', ts: null },
    { type: 'relay.pong', ts: '0' }
  ])('rejects invalid Relay -> Desktop payload: %j', (payload) => {
    expect(isRelayToDesktopMessage(payload)).toBe(false);
  });

  it('returns null for malformed JSON', () => {
    expect(parseRelayToDesktopMessage('{invalid')).toBeNull();
    expect(parseRelayToDesktopMessage('123')).toBeNull();
  });
});

describe('Mobile -> Relay messages', () => {
  const validMessages: RelayMobileToRelayMessage[] = [
    { type: 'relay.pair.claim', code: validCode },
    { type: 'relay.session.resume', sessionId: 'sess-1', sessionToken: 'tok-abc' },
    { type: 'relay.command.request', request: validCommandRequest },
    { type: 'relay.ping', ts: 500 },
    { type: 'relay.pong', ts: 501 }
  ];

  it.each(validMessages)('accepts and round-trips valid message: $type', (msg) => {
    expect(isRelayMobileToRelayMessage(msg)).toBe(true);
    expect(parseRelayMobileToRelayMessage(serializeRelayMobileToRelayMessage(msg))).toEqual(msg);
  });

  it('strictly rejects sessionId / target spoofing on mobile command requests', () => {
    expect(
      isRelayMobileToRelayMessage({
        type: 'relay.command.request',
        sessionId: 'other-session',
        request: validCommandRequest
      })
    ).toBe(false);

    expect(
      isRelayMobileToRelayMessage({
        type: 'relay.command.request',
        desktopId: 'other-desktop',
        request: validCommandRequest
      })
    ).toBe(false);

    expect(
      isRelayMobileToRelayMessage({
        type: 'relay.command.request',
        target: 'other',
        request: validCommandRequest
      })
    ).toBe(false);
  });

  it.each([
    null,
    undefined,
    [],
    {},
    { type: 'relay.unknown' },
    { type: 'relay.pair.request' },
    { type: 'relay.session.revoke', sessionId: 'sess-1' },
    { type: 'relay.state', state: validState },
    { type: 'relay.pair.claim' },
    { type: 'relay.pair.claim', code: '01IO01IO' },
    { type: 'relay.pair.claim', code: '48291A' },
    { type: 'relay.pair.claim', code: '48291' },
    { type: 'relay.pair.claim', code: validCode, sessionId: 'spoof' },
    { type: 'relay.session.resume', sessionId: 'sess-1' },
    { type: 'relay.session.resume', sessionToken: 'tok-abc' },
    { type: 'relay.session.resume', sessionId: '', sessionToken: 'tok-abc' },
    { type: 'relay.session.resume', sessionId: 'sess-1', sessionToken: '   ' },
    { type: 'relay.command.request' },
    { type: 'relay.command.request', request: { type: 'track.play', trackId: 't1' } },
    { type: 'relay.ping', ts: -10 },
    { type: 'relay.pong' }
  ])('rejects invalid Mobile -> Relay payload: %j', (payload) => {
    expect(isRelayMobileToRelayMessage(payload)).toBe(false);
  });

  it('returns null for malformed JSON and oversized payloads', () => {
    expect(parseRelayMobileToRelayMessage('nope')).toBeNull();
    const oversized = JSON.stringify({
      type: 'relay.session.resume',
      sessionId: 's1',
      sessionToken: 't'.repeat(RELAY_MAX_PAYLOAD_BYTES)
    });
    expect(parseRelayMobileToRelayMessage(oversized)).toBeNull();
  });
});

describe('Relay -> Mobile messages', () => {
  const validMessages: RelayToMobileMessage[] = [
    { type: 'relay.pair.ok', sessionId: 'sess-1', sessionToken: 'tok-1' },
    {
      type: 'relay.pair.ok',
      sessionId: 'sess-1',
      sessionToken: 'tok-1',
      desktopName: 'Stage Laptop'
    },
    { type: 'relay.pair.error', error: validError },
    { type: 'relay.session.resumed', sessionId: 'sess-1' },
    { type: 'relay.session.resumed', sessionId: 'sess-1', desktopName: 'Stage Laptop' },
    { type: 'relay.session.revoked' },
    { type: 'relay.session.revoked', reason: 'Revoked by host' },
    { type: 'relay.desktop.status', online: true },
    { type: 'relay.desktop.status', online: false },
    { type: 'relay.state', state: validState },
    { type: 'relay.command.response', response: validCommandSuccess },
    { type: 'relay.command.response', response: validCommandError },
    { type: 'relay.error', error: validError },
    { type: 'relay.ping', ts: 200 },
    { type: 'relay.pong', ts: 201 }
  ];

  it.each(validMessages)('accepts and round-trips valid message: $type', (msg) => {
    expect(isRelayToMobileMessage(msg)).toBe(true);
    expect(parseRelayToMobileMessage(serializeRelayToMobileMessage(msg))).toEqual(msg);
  });

  it.each([
    null,
    undefined,
    [],
    {},
    { type: 'relay.unknown' },
    { type: 'relay.pair.code', code: validCode, expiresAt: 1000 },
    { type: 'relay.pair.ok', sessionId: 'sess-1' },
    { type: 'relay.pair.ok', sessionId: '', sessionToken: 'tok-1' },
    { type: 'relay.pair.ok', sessionId: 'sess-1', sessionToken: 'tok-1', desktopName: '' },
    { type: 'relay.pair.error', error: { code: 'ERR', message: '' } },
    { type: 'relay.session.resumed' },
    { type: 'relay.session.resumed', sessionId: 'sess-1', sessionToken: 'extra' },
    { type: 'relay.session.revoked', reason: '' },
    { type: 'relay.desktop.status' },
    { type: 'relay.desktop.status', online: 'true' },
    { type: 'relay.state', state: validState, sessionId: 'leak' },
    { type: 'relay.state', state: {} },
    { type: 'relay.command.response', response: validCommandSuccess, sessionId: 'leak' },
    { type: 'relay.command.response', response: validCommandRequest },
    { type: 'relay.error', error: null },
    { type: 'relay.ping', ts: NaN },
    { type: 'relay.pong', ts: -1 }
  ])('rejects invalid Relay -> Mobile payload: %j', (payload) => {
    expect(isRelayToMobileMessage(payload)).toBe(false);
  });

  it('returns null for malformed JSON', () => {
    expect(parseRelayToMobileMessage('{corrupt')).toBeNull();
    expect(parseRelayToMobileMessage('[]')).toBeNull();
  });
});
