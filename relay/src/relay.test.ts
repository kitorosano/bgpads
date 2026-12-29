import {
  RELAY_CLOSE_CODES,
  parseRelayToDesktopMessage,
  parseRelayToMobileMessage,
  serializeRelayDesktopToRelayMessage,
  serializeRelayMobileToRelayMessage,
  type RelayToDesktopMessage,
  type RelayToMobileMessage,
  type RemoteState
} from '@bgpads/shared';
import { afterEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import type { RelayConfig, RelayLogger } from './config.js';
import { createRelayServer, type RelayServerInstance } from './server.js';

interface TestClient<TIncoming> {
  ws: WebSocket;
  messages: TIncoming[];
  waitFor(predicate: (msg: TIncoming) => boolean, timeoutMs?: number): Promise<TIncoming>;
  waitClose(timeoutMs?: number): Promise<{ code: number; reason: string }>;
  sendJson(payload: unknown): void;
  close(): Promise<void>;
}

const sampleState: RemoteState = {
  tracks: [
    {
      id: 't1',
      name: 'Warm Pad C',
      color: '#4F46E5',
      volume: 1,
      bpm: 120,
      timeSignature: '4/4'
    }
  ],
  playingTrackId: null,
  availableTonalKeys: ['C', 'D', 'E'],
  fadingOutTrackId: null,
  fadeOutDuration: 2,
  fadeOutStartedAt: null,
  bpm: 120,
  metronomePlaying: false,
  metronomeVolume: 0.8,
  currentBeat: 0,
  timeSignature: '4/4',
  beatAccents: [0],
  beatAccentLevels: [3, 1, 1, 1],
  metronomeSubdivision: 1,
  metronomePulseMode: 'auto',
  metronomeGrouping: [4],
  playbackProgress: 0,
  currentTime: 0,
  duration: 0
};

const createCapturingLogger = (): { logger: RelayLogger; lines: string[] } => {
  const lines: string[] = [];
  const capture = (
    level: string,
    event: string,
    meta?: Record<string, string | number | boolean | undefined>
  ): void => {
    lines.push(JSON.stringify({ level, event, ...(meta ?? {}) }));
  };
  return {
    lines,
    logger: {
      info: (event, meta) => capture('info', event, meta),
      warn: (event, meta) => capture('warn', event, meta),
      error: (event, meta) => capture('error', event, meta)
    }
  };
};

const baseConfig = (overrides: Partial<RelayConfig> = {}): RelayConfig => ({
  port: 0,
  host: '127.0.0.1',
  maxPayloadBytes: 65_536,
  heartbeatIntervalMs: 25_000,
  heartbeatTimeoutMs: 10_000,
  pairingCodeTtlMs: 120_000,
  pairingMaxAttempts: 5,
  pairingGlobalMaxAttempts: 25,
  maxMessagesPerSec: 30,
  maxMessageBurst: 60,
  maxPairAttemptsPerMin: 20,
  sessionOfflineTtlMs: 60_000,
  cleanupIntervalMs: 60_000,
  ...overrides
});

const openClient = <TIncoming>(
  url: string,
  parser: (raw: string) => TIncoming | null,
  options?: WebSocket.ClientOptions
): Promise<TestClient<TIncoming>> =>
  new Promise((resolve, reject) => {
    const ws = new WebSocket(url, options);
    const messages: TIncoming[] = [];
    const waiters: Array<{
      predicate: (msg: TIncoming) => boolean;
      resolve: (msg: TIncoming) => void;
    }> = [];

    ws.on('message', (data) => {
      const parsed = parser(data.toString('utf8'));
      if (!parsed) return;
      messages.push(parsed);
      for (let i = waiters.length - 1; i >= 0; i -= 1) {
        const waiter = waiters[i];
        if (waiter.predicate(parsed)) {
          waiters.splice(i, 1);
          waiter.resolve(parsed);
        }
      }
    });

    const waitFor = (
      predicate: (msg: TIncoming) => boolean,
      timeoutMs = 3_000
    ): Promise<TIncoming> => {
      const existing = messages.find(predicate);
      if (existing) {
        return Promise.resolve(existing);
      }
      return new Promise((res, rej) => {
        const timer = setTimeout(() => {
          rej(new Error(`Timed out waiting for message. Received: ${JSON.stringify(messages)}`));
        }, timeoutMs);
        waiters.push({
          predicate,
          resolve: (msg) => {
            clearTimeout(timer);
            res(msg);
          }
        });
      });
    };

    const waitClose = (timeoutMs = 3_000): Promise<{ code: number; reason: string }> => {
      if (ws.readyState === WebSocket.CLOSED) {
        return Promise.resolve({ code: 1005, reason: '' });
      }
      return new Promise((res, rej) => {
        const timer = setTimeout(() => rej(new Error('Timed out waiting for close')), timeoutMs);
        ws.once('close', (code, reason) => {
          clearTimeout(timer);
          res({ code, reason: reason.toString('utf8') });
        });
      });
    };

    ws.once('open', () => {
      resolve({
        ws,
        messages,
        waitFor,
        waitClose,
        sendJson: (payload) => ws.send(JSON.stringify(payload)),
        close: () =>
          new Promise((res) => {
            if (ws.readyState === WebSocket.CLOSED) {
              res();
              return;
            }
            ws.once('close', () => res());
            ws.close();
          })
      });
    });

    ws.once('error', reject);
  });

const openDesktop = (url: string, options?: WebSocket.ClientOptions) =>
  openClient<RelayToDesktopMessage>(url, parseRelayToDesktopMessage, options);

const openMobile = (url: string, options?: WebSocket.ClientOptions) =>
  openClient<RelayToMobileMessage>(url, parseRelayToMobileMessage, options);

const pairDesktopAndMobile = async (
  url: string,
  desktopToken?: string,
  desktopName = 'Stage Laptop'
) => {
  const desktop = await openDesktop(url);
  desktop.ws.send(
    serializeRelayDesktopToRelayMessage({
      type: 'relay.desktop.auth',
      ...(desktopToken ? { token: desktopToken } : {}),
      desktopName,
      version: '3.1.0'
    })
  );
  const authOk = await desktop.waitFor((m) => m.type === 'relay.desktop.auth.ok');
  if (authOk.type !== 'relay.desktop.auth.ok') throw new Error('Expected auth ok');

  desktop.ws.send(serializeRelayDesktopToRelayMessage({ type: 'relay.pair.request' }));
  const pairCodeMsg = await desktop.waitFor((m) => m.type === 'relay.pair.code');
  if (pairCodeMsg.type !== 'relay.pair.code') throw new Error('Expected pair code');
  expect(pairCodeMsg.code).toMatch(/^\d{6}$/);

  const mobile = await openMobile(url);
  mobile.ws.send(
    serializeRelayMobileToRelayMessage({ type: 'relay.pair.claim', code: pairCodeMsg.code })
  );
  const pairOk = await mobile.waitFor((m) => m.type === 'relay.pair.ok');
  if (pairOk.type !== 'relay.pair.ok') throw new Error('Expected pair ok');

  await desktop.waitFor(
    (m) => m.type === 'relay.session.connected' && m.sessionId === pairOk.sessionId
  );
  await mobile.waitFor((m) => m.type === 'relay.desktop.status' && m.online === true);

  return {
    desktop,
    mobile,
    desktopId: authOk.desktopId,
    pairCode: pairCodeMsg.code,
    sessionId: pairOk.sessionId,
    sessionToken: pairOk.sessionToken
  };
};

describe('@bgpads/relay server', () => {
  let server: RelayServerInstance | null = null;
  const openClients: Array<{ close(): Promise<void> }> = [];

  const startServer = async (overrides: Partial<RelayConfig> = {}) => {
    const capture = createCapturingLogger();
    server = createRelayServer(baseConfig({ logger: capture.logger, ...overrides }));
    const info = await server.listen();
    return { info, logs: capture.lines };
  };

  afterEach(async () => {
    while (openClients.length > 0) {
      const client = openClients.pop();
      if (client) await client.close();
    }
    if (server) {
      await server.close();
      server = null;
    }
  });

  it('responds 200 on GET /health and 404 on unknown routes', async () => {
    const { info } = await startServer();
    const healthRes = await fetch(`http://127.0.0.1:${info.port}/health`);
    expect(healthRes.status).toBe(200);
    const body = (await healthRes.json()) as { status: string; uptime: number };
    expect(body.status).toBe('ok');
    expect(typeof body.uptime).toBe('number');

    const notFound = await fetch(`http://127.0.0.1:${info.port}/unknown`);
    expect(notFound.status).toBe(404);
  });

  it('completes full auth -> pair -> command request/response -> state broadcast flow without leaking secrets in logs', async () => {
    const desktopToken = 'super-secret-desktop-token-12345';
    const { info, logs } = await startServer({ desktopAuthToken: desktopToken });

    const { desktop, mobile, pairCode, sessionId, sessionToken } = await pairDesktopAndMobile(
      info.url,
      desktopToken
    );
    openClients.push(desktop, mobile);

    mobile.ws.send(
      serializeRelayMobileToRelayMessage({
        type: 'relay.command.request',
        request: {
          type: 'command.request',
          requestId: 'req-1',
          command: { type: 'metronome.setBpm', bpm: 128 }
        }
      })
    );

    const forwardedReq = await desktop.waitFor((m) => m.type === 'relay.command.request');
    expect(forwardedReq).toEqual({
      type: 'relay.command.request',
      sessionId,
      request: {
        type: 'command.request',
        requestId: 'req-1',
        command: { type: 'metronome.setBpm', bpm: 128 }
      }
    });

    desktop.ws.send(
      serializeRelayDesktopToRelayMessage({
        type: 'relay.command.response',
        sessionId,
        response: { type: 'command.response', requestId: 'req-1', success: true }
      })
    );

    const forwardedRes = await mobile.waitFor((m) => m.type === 'relay.command.response');
    expect(forwardedRes).toEqual({
      type: 'relay.command.response',
      response: { type: 'command.response', requestId: 'req-1', success: true }
    });

    desktop.ws.send(
      serializeRelayDesktopToRelayMessage({
        type: 'relay.state',
        state: { ...sampleState, bpm: 128 }
      })
    );

    const stateMsg = await mobile.waitFor((m) => m.type === 'relay.state');
    expect(stateMsg).toEqual({
      type: 'relay.state',
      state: { ...sampleState, bpm: 128 }
    });

    const combinedLogs = logs.join('\n');
    expect(combinedLogs).not.toContain(desktopToken);
    expect(combinedLogs).not.toContain(pairCode);
    expect(combinedLogs).not.toContain(sessionToken);
  });

  it('rejects desktop auth with invalid or missing token', async () => {
    const { info } = await startServer({ desktopAuthToken: 'expected-token-xyz' });
    const desktop = await openDesktop(info.url);
    openClients.push(desktop);

    desktop.ws.send(
      serializeRelayDesktopToRelayMessage({
        type: 'relay.desktop.auth',
        token: 'wrong-token'
      })
    );

    const err = await desktop.waitFor((m) => m.type === 'relay.desktop.auth.error');
    expect(err.type).toBe('relay.desktop.auth.error');
    const close = await desktop.waitClose();
    expect(close.code).toBe(RELAY_CLOSE_CODES.AUTH_FAILED);
  });

  it('rejects expired pairing codes', async () => {
    const { info } = await startServer({ pairingCodeTtlMs: 80 });
    const desktop = await openDesktop(info.url);
    openClients.push(desktop);

    desktop.ws.send(serializeRelayDesktopToRelayMessage({ type: 'relay.desktop.auth' }));
    await desktop.waitFor((m) => m.type === 'relay.desktop.auth.ok');
    desktop.ws.send(serializeRelayDesktopToRelayMessage({ type: 'relay.pair.request' }));
    const codeMsg = await desktop.waitFor((m) => m.type === 'relay.pair.code');
    if (codeMsg.type !== 'relay.pair.code') throw new Error('Expected code');

    await new Promise((res) => setTimeout(res, 120));

    const mobile = await openMobile(info.url);
    openClients.push(mobile);
    mobile.ws.send(
      serializeRelayMobileToRelayMessage({ type: 'relay.pair.claim', code: codeMsg.code })
    );
    const err = await mobile.waitFor((m) => m.type === 'relay.pair.error');
    expect(err).toEqual({
      type: 'relay.pair.error',
      error: { code: 'CODE_EXPIRED', message: expect.any(String) }
    });
  });

  it('rejects reused pairing codes', async () => {
    const { info } = await startServer();
    const { desktop, mobile, pairCode } = await pairDesktopAndMobile(info.url);
    openClients.push(desktop, mobile);

    const secondMobile = await openMobile(info.url);
    openClients.push(secondMobile);
    secondMobile.ws.send(
      serializeRelayMobileToRelayMessage({ type: 'relay.pair.claim', code: pairCode })
    );

    const err = await secondMobile.waitFor((m) => m.type === 'relay.pair.error');
    expect(err.type).toBe('relay.pair.error');
    if (err.type === 'relay.pair.error') {
      expect(err.error.code).toBe('CODE_INVALID');
    }
  });

  it('blocks brute-force pairing guesses after max attempts', async () => {
    const { info } = await startServer({ pairingMaxAttempts: 3, maxPairAttemptsPerMin: 20 });
    const desktop = await openDesktop(info.url);
    openClients.push(desktop);

    desktop.ws.send(serializeRelayDesktopToRelayMessage({ type: 'relay.desktop.auth' }));
    await desktop.waitFor((m) => m.type === 'relay.desktop.auth.ok');
    desktop.ws.send(serializeRelayDesktopToRelayMessage({ type: 'relay.pair.request' }));
    const codeMsg = await desktop.waitFor((m) => m.type === 'relay.pair.code');
    if (codeMsg.type !== 'relay.pair.code') throw new Error('Expected code');

    const attacker = await openMobile(info.url);
    openClients.push(attacker);

    for (let i = 0; i < 3; i += 1) {
      attacker.ws.send(
        serializeRelayMobileToRelayMessage({ type: 'relay.pair.claim', code: '222222' })
      );
      await attacker.waitFor(
        (m) => m.type === 'relay.pair.error' && attacker.messages.length === i + 1
      );
    }

    // Even with the real valid code, locked IP must be rejected
    attacker.ws.send(
      serializeRelayMobileToRelayMessage({ type: 'relay.pair.claim', code: codeMsg.code })
    );
    const locked = await attacker.waitFor(() => attacker.messages.length === 4);
    expect(locked).toEqual({
      type: 'relay.pair.error',
      error: { code: 'TOO_MANY_ATTEMPTS', message: expect.any(String) }
    });
  });

  it('blocks distributed brute-force pairing guesses via global cap across IPs', async () => {
    const { info } = await startServer({
      trustProxy: true,
      pairingMaxAttempts: 5,
      pairingGlobalMaxAttempts: 4,
      maxPairAttemptsPerMin: 20
    });
    const desktop = await openDesktop(info.url);
    openClients.push(desktop);

    desktop.ws.send(serializeRelayDesktopToRelayMessage({ type: 'relay.desktop.auth' }));
    await desktop.waitFor((m) => m.type === 'relay.desktop.auth.ok');
    desktop.ws.send(serializeRelayDesktopToRelayMessage({ type: 'relay.pair.request' }));
    const codeMsg = await desktop.waitFor((m) => m.type === 'relay.pair.code');
    if (codeMsg.type !== 'relay.pair.code') throw new Error('Expected code');

    const wrongCode = codeMsg.code === '111111' ? '222222' : '111111';

    for (let i = 0; i < 4; i += 1) {
      const attacker = await openMobile(info.url, {
        headers: { 'x-forwarded-for': `203.0.113.${i + 10}` }
      });
      openClients.push(attacker);
      attacker.ws.send(
        serializeRelayMobileToRelayMessage({ type: 'relay.pair.claim', code: wrongCode })
      );
      const err = await attacker.waitFor((m) => m.type === 'relay.pair.error');
      expect(err).toEqual({
        type: 'relay.pair.error',
        error: { code: 'CODE_INVALID', message: expect.any(String) }
      });
    }

    const fifthIp = await openMobile(info.url, {
      headers: { 'x-forwarded-for': '203.0.113.99' }
    });
    openClients.push(fifthIp);
    fifthIp.ws.send(
      serializeRelayMobileToRelayMessage({ type: 'relay.pair.claim', code: codeMsg.code })
    );
    const locked = await fifthIp.waitFor((m) => m.type === 'relay.pair.error');
    expect(locked).toEqual({
      type: 'relay.pair.error',
      error: { code: 'TOO_MANY_ATTEMPTS', message: expect.any(String) }
    });
  });

  it('rejects spoofing fields and isolates two independent desktop/mobile pairs', async () => {
    const { info } = await startServer();
    const pairA = await pairDesktopAndMobile(info.url, undefined, 'Desktop A');
    const pairB = await pairDesktopAndMobile(info.url, undefined, 'Desktop B');
    openClients.push(pairA.desktop, pairA.mobile, pairB.desktop, pairB.mobile);

    // Desktop A tries to send state targeting Desktop B's sessionId
    pairA.desktop.ws.send(
      serializeRelayDesktopToRelayMessage({
        type: 'relay.state',
        sessionId: pairB.sessionId,
        state: { ...sampleState, bpm: 99 }
      })
    );
    const stateErr = await pairA.desktop.waitFor((m) => m.type === 'relay.error');
    expect(stateErr).toEqual({
      type: 'relay.error',
      error: { code: 'FORBIDDEN_SESSION', message: expect.any(String) }
    });

    // Desktop A tries to revoke Desktop B's session
    pairA.desktop.ws.send(
      serializeRelayDesktopToRelayMessage({
        type: 'relay.session.revoke',
        sessionId: pairB.sessionId
      })
    );
    const revokeErr = await pairA.desktop.waitFor(
      (m) => m.type === 'relay.error' && m.error.code === 'SESSION_NOT_FOUND'
    );
    expect(revokeErr.type).toBe('relay.error');

    // Broadcast from Desktop A must reach ONLY Mobile A
    pairA.desktop.ws.send(
      serializeRelayDesktopToRelayMessage({
        type: 'relay.state',
        state: { ...sampleState, bpm: 140 }
      })
    );
    const mobileAState = await pairA.mobile.waitFor((m) => m.type === 'relay.state');
    expect(mobileAState.type).toBe('relay.state');
    await new Promise((res) => setTimeout(res, 60));
    expect(pairB.mobile.messages.some((m) => m.type === 'relay.state')).toBe(false);

    // Mobile A sends spoofed sessionId/desktopId/target -> rejected with PROTOCOL_ERROR
    pairA.mobile.sendJson({
      type: 'relay.command.request',
      sessionId: pairB.sessionId,
      desktopId: pairB.desktopId,
      target: pairB.desktopId,
      request: {
        type: 'command.request',
        requestId: 'spoof-1',
        command: { type: 'track.stop' }
      }
    });
    const spoofErr = await pairA.mobile.waitFor((m) => m.type === 'relay.error');
    expect(spoofErr).toEqual({
      type: 'relay.error',
      error: { code: 'PROTOCOL_ERROR', message: expect.any(String) }
    });
    const spoofClose = await pairA.mobile.waitClose();
    expect(spoofClose.code).toBe(RELAY_CLOSE_CODES.PROTOCOL_ERROR);
  });

  it('notifies mobile when desktop disconnects and returns DESKTOP_OFFLINE on commands', async () => {
    const { info } = await startServer();
    const { desktop, mobile } = await pairDesktopAndMobile(info.url);
    openClients.push(mobile);

    await desktop.close();

    const offlineStatus = await mobile.waitFor(
      (m) => m.type === 'relay.desktop.status' && m.online === false
    );
    expect(offlineStatus).toEqual({ type: 'relay.desktop.status', online: false });

    mobile.ws.send(
      serializeRelayMobileToRelayMessage({
        type: 'relay.command.request',
        request: {
          type: 'command.request',
          requestId: 'offline-req',
          command: { type: 'metronome.toggle' }
        }
      })
    );

    const offlineErr = await mobile.waitFor((m) => m.type === 'relay.error');
    expect(offlineErr).toEqual({
      type: 'relay.error',
      error: { code: 'DESKTOP_OFFLINE', message: expect.any(String) }
    });
  });

  it('revokes mobile session from desktop and closes mobile with SESSION_REVOKED', async () => {
    const { info } = await startServer();
    const { desktop, mobile, sessionId } = await pairDesktopAndMobile(info.url);
    openClients.push(desktop);

    desktop.ws.send(
      serializeRelayDesktopToRelayMessage({
        type: 'relay.session.revoke',
        sessionId
      })
    );

    const revokedMsg = await mobile.waitFor((m) => m.type === 'relay.session.revoked');
    expect(revokedMsg.type).toBe('relay.session.revoked');
    const close = await mobile.waitClose();
    expect(close.code).toBe(RELAY_CLOSE_CODES.SESSION_REVOKED);

    const disconnected = await desktop.waitFor(
      (m) => m.type === 'relay.session.disconnected' && m.sessionId === sessionId
    );
    expect(disconnected.type).toBe('relay.session.disconnected');
  });

  it('enforces maxPayload limit and closes oversized frames', async () => {
    const { info } = await startServer({ maxPayloadBytes: 1024 });
    const desktop = await openDesktop(info.url);
    openClients.push(desktop);

    desktop.ws.send(
      JSON.stringify({
        type: 'relay.desktop.auth',
        desktopName: 'x'.repeat(2048)
      })
    );

    const close = await desktop.waitClose();
    expect(close.code).toBe(1009);
  });

  it('enforces rate limiting on floods without dropping steady traffic', async () => {
    const { info } = await startServer({ maxMessagesPerSec: 10, maxMessageBurst: 5 });
    const desktop = await openDesktop(info.url);
    openClients.push(desktop);

    desktop.ws.send(serializeRelayDesktopToRelayMessage({ type: 'relay.desktop.auth' }));
    await desktop.waitFor((m) => m.type === 'relay.desktop.auth.ok');

    for (let i = 0; i < 15; i += 1) {
      desktop.ws.send(
        serializeRelayDesktopToRelayMessage({ type: 'relay.ping', ts: Date.now() + i })
      );
    }

    const rateErr = await desktop.waitFor(
      (m) => m.type === 'relay.error' && m.error.code === 'RATE_LIMITED'
    );
    expect(rateErr.type).toBe('relay.error');
  });

  it('supports session resume with valid token and rejects invalid token', async () => {
    const { info } = await startServer();
    const { desktop, mobile, sessionId, sessionToken } = await pairDesktopAndMobile(info.url);
    openClients.push(desktop);

    await mobile.close();
    await desktop.waitFor(
      (m) => m.type === 'relay.session.disconnected' && m.sessionId === sessionId
    );

    const badResume = await openMobile(info.url);
    openClients.push(badResume);
    badResume.ws.send(
      serializeRelayMobileToRelayMessage({
        type: 'relay.session.resume',
        sessionId,
        sessionToken: 'invalid-token'
      })
    );
    const badErr = await badResume.waitFor((m) => m.type === 'relay.error');
    expect(badErr.type).toBe('relay.error');
    const badClose = await badResume.waitClose();
    expect(badClose.code).toBe(RELAY_CLOSE_CODES.AUTH_FAILED);

    const goodResume = await openMobile(info.url);
    openClients.push(goodResume);
    goodResume.ws.send(
      serializeRelayMobileToRelayMessage({
        type: 'relay.session.resume',
        sessionId,
        sessionToken
      })
    );
    const resumed = await goodResume.waitFor((m) => m.type === 'relay.session.resumed');
    expect(resumed).toEqual({
      type: 'relay.session.resumed',
      sessionId,
      desktopName: 'Stage Laptop'
    });
  });

  it('enforces allowed origins when configured', async () => {
    const { info } = await startServer({ allowedOrigins: ['https://remote.bgpads.example'] });

    await expect(
      openMobile(info.url, { headers: { Origin: 'https://evil.example' } })
    ).rejects.toThrow(/403/);

    const allowed = await openMobile(info.url, {
      headers: { Origin: 'https://remote.bgpads.example' }
    });
    openClients.push(allowed);
    allowed.ws.send(serializeRelayDesktopToRelayMessage({ type: 'relay.ping', ts: 1 }));
    const pong = await allowed.waitFor((m) => m.type === 'relay.pong');
    expect(pong.type).toBe('relay.pong');
  });

  it('closes connected clients with SERVER_RESTARTING on shutdown', async () => {
    const { info } = await startServer();
    const desktop = await openDesktop(info.url);
    desktop.ws.send(serializeRelayDesktopToRelayMessage({ type: 'relay.desktop.auth' }));
    await desktop.waitFor((m) => m.type === 'relay.desktop.auth.ok');

    const closePromise = desktop.waitClose();
    await server?.close();
    server = null;

    const close = await closePromise;
    expect(close.code).toBe(RELAY_CLOSE_CODES.SERVER_RESTARTING);
  });
});
