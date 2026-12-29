import {
  audioOutputManager,
  createContextWithSink,
  getContextSinkId,
  setContextSinkId,
  type OutputDeviceStatus
} from '../audio/audioOutputManager';
import { AudioBufferCache } from './AudioBufferCache';

export interface AudioEnginePlayOptions {
  volume: number;
  fadeOutDuration: number;
  loop?: boolean;
}

type AudioEndedListener = (audioKey: string) => void;
type OutputSyncReason = 'manual' | 'devicechange' | 'before-play';

const IDLE_SUSPEND_DELAY_MS = 1500;

export class AudioEngine {
  private audioContext: AudioContext | null = null;
  private activeSource: AudioBufferSourceNode | null = null;
  private activeAudioKey: string | null = null;
  private gainNode: GainNode | null = null;

  private readonly bufferCache = new AudioBufferCache();
  private readonly pendingLoads = new Map<string, Promise<AudioBuffer>>();
  private readonly playingAudioKeys = new Map<string, number>();

  private playRequestId = 0;

  private preferredOutputId = 'default';
  private preferredOutputLabel = '';
  private appliedSinkId: string | null = null;
  private lastDeviceStatus: OutputDeviceStatus = 'default';
  private outputSyncPromise: Promise<void> = Promise.resolve();

  private idleSuspendTimer: ReturnType<typeof setTimeout> | null = null;
  private fadeOutEndsAtMs = 0;

  private readonly endedListeners = new Set<AudioEndedListener>();

  constructor() {
    audioOutputManager.subscribe((_devices, fromDeviceChange) => {
      if (!this.audioContext) return;
      void this.enqueueOutputSync(fromDeviceChange ? 'devicechange' : 'manual');
    });
  }

  onEnded(listener: AudioEndedListener): () => void {
    this.endedListeners.add(listener);

    return () => {
      this.endedListeners.delete(listener);
    };
  }

  private emitEnded(audioKey: string): void {
    for (const listener of this.endedListeners) {
      listener(audioKey);
    }
  }

  private cancelIdleSuspend(): void {
    if (this.idleSuspendTimer !== null) {
      clearTimeout(this.idleSuspendTimer);
      this.idleSuspendTimer = null;
    }
  }

  private scheduleIdleSuspend(): void {
    if (!this.audioContext) return;
    if (this.playingAudioKeys.size > 0 || this.activeSource !== null) return;

    this.cancelIdleSuspend();

    const remainingFadeMs = Math.max(0, this.fadeOutEndsAtMs - performance.now());
    const delayMs = remainingFadeMs + IDLE_SUSPEND_DELAY_MS;
    const targetContext = this.audioContext;

    this.idleSuspendTimer = setTimeout(() => {
      this.idleSuspendTimer = null;
      if (this.audioContext !== targetContext) return;
      if (this.playingAudioKeys.size > 0 || this.activeSource !== null) return;
      if (performance.now() < this.fadeOutEndsAtMs) {
        this.scheduleIdleSuspend();
        return;
      }
      if (targetContext.state === 'running') {
        void targetContext.suspend().catch((error) => {
          console.warn('Failed to suspend idle AudioContext:', error);
        });
      }
    }, delayMs);
  }

  private enqueueOutputSync(reason: OutputSyncReason): Promise<void> {
    const next = this.outputSyncPromise
      .catch(() => undefined)
      .then(() => this.performOutputSync(reason));
    this.outputSyncPromise = next;
    return next;
  }

  private async ensureOutputDeviceReady(): Promise<AudioContext> {
    await this.enqueueOutputSync('before-play');
    if (!this.audioContext) {
      this.audioContext = await createContextWithSink('');
      this.appliedSinkId = '';
    }
    return this.audioContext;
  }

  private async recycleAudioContext(targetSinkId: string): Promise<void> {
    this.cancelIdleSuspend();

    const oldContext = this.audioContext;
    const interruptedKey = this.activeAudioKey;
    const keysToClear = Array.from(this.playingAudioKeys.keys());

    if (this.activeSource) {
      // Prevent stale onended callbacks from firing after recycling.
      this.activeSource.onended = null;
      try {
        this.activeSource.stop();
      } catch {
        // Source may already be stopped.
      }
      this.activeSource = null;
    }

    this.activeAudioKey = null;
    this.gainNode = null;
    this.fadeOutEndsAtMs = 0;
    this.playingAudioKeys.clear();

    for (const key of keysToClear) {
      this.bufferCache.deleteIfUnreferenced(key);
    }

    // Create the new context while preserving AudioBufferCache completely intact.
    // Decoded AudioBuffer instances remain valid across AudioContext instances.
    const nextContext = await createContextWithSink(targetSinkId);
    this.audioContext = nextContext;
    this.appliedSinkId = targetSinkId;

    if (oldContext) {
      void oldContext.close().catch((error) => {
        console.warn('Failed to close recycled AudioContext:', error);
      });
    }

    if (interruptedKey) {
      this.emitEnded(interruptedKey);
    }
  }

  private async performOutputSync(reason: OutputSyncReason): Promise<void> {
    if (!this.audioContext && reason !== 'before-play') {
      return;
    }

    if (this.preferredOutputId && this.preferredOutputId !== 'default') {
      await audioOutputManager.ensureLoaded();
    }

    const resolved = audioOutputManager.resolveOutputDevice(
      this.preferredOutputId,
      this.preferredOutputLabel
    );

    if (!this.audioContext) {
      this.audioContext = await createContextWithSink(resolved.sinkId);
      this.appliedSinkId = resolved.sinkId;
      this.lastDeviceStatus = resolved.status;
      return;
    }

    const ctx = this.audioContext;
    const currentSinkId = getContextSinkId(ctx);
    const reconnected =
      reason === 'devicechange' &&
      this.lastDeviceStatus === 'disconnected' &&
      (resolved.status === 'connected' || resolved.status === 'rebound-by-label');
    const needsSwitch =
      currentSinkId !== resolved.sinkId || this.appliedSinkId !== resolved.sinkId || reconnected;

    this.lastDeviceStatus = resolved.status;

    if (!needsSwitch) {
      return;
    }

    // On hot-plug reconnection, Chromium can hold onto a stale OS endpoint,
    // so recycle directly. Otherwise try setSinkId first and recycle if it fails or mismatches.
    if (!reconnected && 'setSinkId' in ctx) {
      const switched = await setContextSinkId(ctx, resolved.sinkId);
      if (switched) {
        this.appliedSinkId = resolved.sinkId;
        return;
      }
    }

    // If audio was playing and recycling is required, recycleAudioContext stops the old source
    // and emits ended so UI state resets cleanly without throwing.
    await this.recycleAudioContext(resolved.sinkId);
  }

  private async loadAndDecodeBuffer(audioKey: string, filePath: string): Promise<AudioBuffer> {
    this.cancelIdleSuspend();
    const context = await this.ensureOutputDeviceReady();

    const fileBuffer = await window.api.readBuffer(filePath);
    // Slice to avoid retaining the full underlying IPC slab in decoded buffer staging memory.
    const arrayBuffer = fileBuffer.buffer.slice(
      fileBuffer.byteOffset,
      fileBuffer.byteOffset + fileBuffer.byteLength
    ) as ArrayBuffer;

    const decodedBuffer = await context.decodeAudioData(arrayBuffer);
    this.bufferCache.set(audioKey, decodedBuffer);
    this.scheduleIdleSuspend();

    return decodedBuffer;
  }

  private markAudioKeyPlaying(audioKey: string): void {
    const count = this.playingAudioKeys.get(audioKey) ?? 0;
    this.playingAudioKeys.set(audioKey, count + 1);
  }

  private markAudioKeyStopped(audioKey: string): void {
    const count = this.playingAudioKeys.get(audioKey) ?? 0;

    if (count <= 1) {
      this.playingAudioKeys.delete(audioKey);
      this.bufferCache.deleteIfUnreferenced(audioKey);

      if (this.playingAudioKeys.size === 0 && this.activeSource === null) {
        this.scheduleIdleSuspend();
      }
      return;
    }

    this.playingAudioKeys.set(audioKey, count - 1);
  }

  async setOutputDevice(deviceId?: string, deviceLabel?: string): Promise<void> {
    this.preferredOutputId = deviceId || 'default';
    this.preferredOutputLabel = this.preferredOutputId === 'default' ? '' : (deviceLabel ?? '');

    // Keep AudioContext creation lazy until audio is actually loaded or played.
    if (!this.audioContext) {
      return;
    }

    await this.enqueueOutputSync('manual');
  }

  async loadBuffer(audioKey: string, filePath: string): Promise<AudioBuffer> {
    const cachedBuffer = this.bufferCache.get(audioKey);
    if (cachedBuffer) return cachedBuffer;

    const pendingLoad = this.pendingLoads.get(audioKey);
    if (pendingLoad) return pendingLoad;

    const loadPromise = this.loadAndDecodeBuffer(audioKey, filePath);
    this.pendingLoads.set(audioKey, loadPromise);

    try {
      return await loadPromise;
    } finally {
      if (this.pendingLoads.get(audioKey) === loadPromise) {
        this.pendingLoads.delete(audioKey);
      }
    }
  }

  async preload(audioKey: string, filePath: string): Promise<void> {
    await this.loadBuffer(audioKey, filePath);
  }

  async play(
    audioKey: string,
    filePath: string,
    options: AudioEnginePlayOptions
  ): Promise<AudioBuffer | null> {
    const requestId = ++this.playRequestId;
    this.cancelIdleSuspend();

    const buffer = await this.loadBuffer(audioKey, filePath);

    // Another play request was made while this buffer was loading.
    // The newest request always wins.
    if (requestId !== this.playRequestId) return null;

    const context = await this.ensureOutputDeviceReady();
    if (requestId !== this.playRequestId) return null;

    this.cancelIdleSuspend();

    if (context.state === 'suspended') {
      await context.resume();
      if (requestId !== this.playRequestId) return null;
    }

    // Re-read in case the context was swapped while resuming.
    const activeContext = this.audioContext;
    if (!activeContext) return null;

    this.fadeOutActiveSource(options.fadeOutDuration);

    const source = activeContext.createBufferSource();
    source.buffer = buffer;
    source.loop = Boolean(options.loop);

    const gain = activeContext.createGain();
    gain.gain.value = options.volume;

    source.connect(gain);
    gain.connect(activeContext.destination);

    source.start();
    this.markAudioKeyPlaying(audioKey);

    this.activeSource = source;
    this.activeAudioKey = audioKey;
    this.gainNode = gain;

    source.onended = () => {
      this.markAudioKeyStopped(audioKey);

      if (this.activeSource !== source) return;

      this.activeSource = null;
      this.activeAudioKey = null;
      this.gainNode = null;

      this.emitEnded(audioKey);
    };

    return buffer;
  }

  stop(fadeOutDuration: number): void {
    this.playRequestId++;
    this.fadeOutActiveSource(fadeOutDuration);
    this.scheduleIdleSuspend();
  }

  setVolume(volume: number): void {
    if (!this.audioContext || !this.gainNode) return;

    this.gainNode.gain.setTargetAtTime(Math.max(0, volume), this.audioContext.currentTime, 0.015);
  }

  setLoop(loop: boolean): void {
    if (!this.activeSource) return;

    this.activeSource.loop = loop;
  }

  retain(audioKey: string): void {
    this.bufferCache.retain(audioKey);
  }

  release(audioKey: string): boolean {
    const isPlaying = this.playingAudioKeys.has(audioKey);

    return this.bufferCache.release(audioKey, !isPlaying);
  }

  releaseUnreferenced(audioKey: string): boolean {
    if (this.playingAudioKeys.has(audioKey)) return false;

    return this.bufferCache.deleteIfUnreferenced(audioKey);
  }

  clearCache(): void {
    this.bufferCache.clear();
  }

  hasCached(audioKey: string): boolean {
    return this.bufferCache.has(audioKey);
  }

  getEstimatedCacheMemoryUsage(): number {
    return this.bufferCache.getEstimatedMemoryUsage();
  }

  private fadeOutActiveSource(duration: number): void {
    if (!this.audioContext || !this.activeSource || !this.gainNode) return;

    const context = this.audioContext;
    const source = this.activeSource;
    const gain = this.gainNode;
    const safeDuration = Math.max(0, duration);

    gain.gain.cancelScheduledValues(context.currentTime);
    gain.gain.setValueAtTime(gain.gain.value, context.currentTime);
    gain.gain.linearRampToValueAtTime(0, context.currentTime + safeDuration);

    source.stop(context.currentTime + safeDuration);
    this.fadeOutEndsAtMs = Math.max(this.fadeOutEndsAtMs, performance.now() + safeDuration * 1000);

    this.activeSource = null;
    this.activeAudioKey = null;
    this.gainNode = null;
  }
}

export const audioEngine = new AudioEngine();
