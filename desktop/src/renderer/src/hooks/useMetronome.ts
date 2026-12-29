import {
  BeatAccentLevel,
  getSecondsPerTick,
  ParsedMeter,
  parseTimeSignature
} from '@bgpads/shared';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_METRONOME_TIME_SIGNATURE } from '../../../constants';
import {
  audioOutputManager,
  createContextWithSink,
  getContextSinkId,
  setContextSinkId,
  type OutputDeviceStatus
} from '../audio/audioOutputManager';
import { useAppConfig } from './useAppConfig';

type OutputSyncReason = 'config-change' | 'devicechange' | 'before-start';

const LOOKAHEAD_MS = 25.0;
const SCHEDULE_AHEAD_SECONDS = 0.1;
const STALE_CLOCK_THRESHOLD_SECONDS = 0.2;
const VOLUME_RAMP_TIME_CONSTANT = 0.015;
const MIN_DECAY_SECONDS = 0.015;
const STOP_SUSPEND_DELAY_MS = 120;

export const useMetronome = (
  bpm: number,
  timeSignature: string = DEFAULT_METRONOME_TIME_SIGNATURE,
  onBeat?: (beat: number) => void
) => {
  const {
    metronomeFrequency,
    metronomeDecay,
    metronomeHarmonicCount,
    metronomeOutputDeviceId,
    metronomeOutputDeviceLabel,
    metronomeVolume,
    metronomeAccentFrequency,
    metronomeAccentDecay,
    metronomeAccentHarmonicCount,
    beatAccentLevels,
    metronomeSubdivision,
    metronomePulseMode
  } = useAppConfig();

  const [isPlaying, setIsPlaying] = useState(false);
  const isPlayingRef = useRef(false);
  const startTokenRef = useRef(0);

  const audioContextRef = useRef<AudioContext | null>(null);
  const masterGainRef = useRef<GainNode | null>(null);
  // PeriodicWave instances are bound to the AudioContext that created them.
  // Always clear this cache when recycling AudioContext!
  const periodicWaveCacheRef = useRef<Map<number, PeriodicWave>>(new Map());
  const nextNoteTimeRef = useRef<number>(0);

  const workerRef = useRef<Worker | null>(null);
  const workerUnavailableRef = useRef(false);
  const fallbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const suspendTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const beatTimeoutsRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());

  const currentBeatRef = useRef<number>(0);
  const currentSubTickRef = useRef<number>(0);

  const preferredOutputRef = useRef<{ id: string; label: string }>({
    id: metronomeOutputDeviceId,
    label: metronomeOutputDeviceLabel
  });
  const appliedSinkIdRef = useRef<string | null>(null);
  const lastDeviceStatusRef = useRef<OutputDeviceStatus>('default');
  const outputSyncPromiseRef = useRef<Promise<void>>(Promise.resolve());

  const parsedMeter = useMemo<ParsedMeter>(
    () => parseTimeSignature(timeSignature),
    [timeSignature]
  );
  const parsedMeterRef = useRef<ParsedMeter>(parsedMeter);

  useEffect(() => {
    parsedMeterRef.current = parsedMeter;
    currentBeatRef.current = currentBeatRef.current % parsedMeter.numerator;
    currentSubTickRef.current = 0;
  }, [parsedMeter]);

  const bpmRef = useRef(bpm);
  useEffect(() => {
    bpmRef.current = bpm;
  }, [bpm]);

  const frequencyRef = useRef(metronomeFrequency);
  const decayRef = useRef(metronomeDecay);
  const harmonicCountRef = useRef(metronomeHarmonicCount);
  const volumeRef = useRef(metronomeVolume);
  const accentFrequencyRef = useRef(metronomeAccentFrequency);
  const accentDecayRef = useRef(metronomeAccentDecay);
  const accentHarmonicCountRef = useRef(metronomeAccentHarmonicCount);
  const beatAccentLevelsRef = useRef<BeatAccentLevel[]>(beatAccentLevels);
  const subdivisionRef = useRef(metronomeSubdivision);
  const pulseModeRef = useRef(metronomePulseMode);

  useEffect(() => {
    frequencyRef.current = metronomeFrequency;
  }, [metronomeFrequency]);

  useEffect(() => {
    decayRef.current = metronomeDecay;
  }, [metronomeDecay]);

  useEffect(() => {
    harmonicCountRef.current = metronomeHarmonicCount;
  }, [metronomeHarmonicCount]);

  useEffect(() => {
    const safeVolume = Math.max(0, metronomeVolume);
    volumeRef.current = safeVolume;

    const ctx = audioContextRef.current;
    const masterGain = masterGainRef.current;
    if (ctx && masterGain) {
      masterGain.gain.setTargetAtTime(safeVolume, ctx.currentTime, VOLUME_RAMP_TIME_CONSTANT);
    }
  }, [metronomeVolume]);

  useEffect(() => {
    accentFrequencyRef.current = metronomeAccentFrequency;
  }, [metronomeAccentFrequency]);

  useEffect(() => {
    accentDecayRef.current = metronomeAccentDecay;
  }, [metronomeAccentDecay]);

  useEffect(() => {
    accentHarmonicCountRef.current = metronomeAccentHarmonicCount;
  }, [metronomeAccentHarmonicCount]);

  useEffect(() => {
    beatAccentLevelsRef.current = beatAccentLevels;
  }, [beatAccentLevels]);

  useEffect(() => {
    subdivisionRef.current = metronomeSubdivision;
    if (currentSubTickRef.current >= metronomeSubdivision) {
      currentSubTickRef.current = 0;
    }
  }, [metronomeSubdivision]);

  useEffect(() => {
    pulseModeRef.current = metronomePulseMode;
  }, [metronomePulseMode]);

  const onBeatRef = useRef(onBeat);
  useEffect(() => {
    onBeatRef.current = onBeat;
  }, [onBeat]);

  const clearPendingSuspend = useCallback(() => {
    if (suspendTimerRef.current !== null) {
      clearTimeout(suspendTimerRef.current);
      suspendTimerRef.current = null;
    }
  }, []);

  const clearPendingTimeouts = useCallback(() => {
    beatTimeoutsRef.current.forEach((id) => clearTimeout(id));
    beatTimeoutsRef.current.clear();
  }, []);

  const getPeriodicWave = useCallback(
    (ctx: AudioContext, rawHarmonicCount: number): PeriodicWave => {
      const harmonicCount = Math.max(1, Math.min(50, Math.round(rawHarmonicCount)));
      const cached = periodicWaveCacheRef.current.get(harmonicCount);
      if (cached) return cached;

      const length = harmonicCount + 1;
      const real = new Float32Array(length);
      const imag = new Float32Array(length);
      real[0] = 0;
      imag[0] = 0;

      for (let i = 1; i < length; i += 1) {
        real[i] = 1;
        imag[i] = 0;
      }

      const wave = ctx.createPeriodicWave(real, imag, { disableNormalization: false });
      periodicWaveCacheRef.current.set(harmonicCount, wave);
      return wave;
    },
    []
  );

  const advancePointer = useCallback(() => {
    const secondsPerTick = getSecondsPerTick(
      bpmRef.current,
      parsedMeterRef.current.meterType,
      pulseModeRef.current,
      subdivisionRef.current
    );
    nextNoteTimeRef.current += secondsPerTick;

    const nextSubTick = currentSubTickRef.current + 1;
    if (nextSubTick >= subdivisionRef.current) {
      currentSubTickRef.current = 0;
      currentBeatRef.current = (currentBeatRef.current + 1) % parsedMeterRef.current.numerator;
    } else {
      currentSubTickRef.current = nextSubTick;
    }
  }, []);

  const scheduleNote = useCallback(
    (time: number, beatIndex: number, subTick: number) => {
      const ctx = audioContextRef.current;
      const masterGain = masterGainRef.current;
      if (!ctx || !masterGain) return;

      const level: BeatAccentLevel = beatAccentLevelsRef.current[beatIndex] ?? 1;
      const isMutedMainBeat = subTick === 0 && level === 0;
      const isSilentMaster = volumeRef.current <= 0.0001;

      if (!isMutedMainBeat && !isSilentMaster) {
        const baseFreq = frequencyRef.current;
        const accentFreq = accentFrequencyRef.current;
        const baseDecay = decayRef.current;
        const accentDecay = accentDecayRef.current;
        const baseHarmonics = harmonicCountRef.current;
        const accentHarmonics = accentHarmonicCountRef.current;

        let frequency: number;
        let tierGain: number;
        let decay: number;
        let harmonicCount: number;

        if (subTick > 0) {
          frequency = Math.round(baseFreq * 0.72);
          tierGain = 0.34;
          decay = Math.max(MIN_DECAY_SECONDS, baseDecay * 0.55);
          harmonicCount = Math.max(1, Math.min(2, baseHarmonics));
        } else if (level === 3) {
          frequency = accentFreq;
          tierGain = 1.0;
          decay = Math.max(MIN_DECAY_SECONDS, accentDecay);
          harmonicCount = Math.max(1, accentHarmonics);
        } else if (level === 2) {
          frequency = Math.round(baseFreq + (accentFreq - baseFreq) * 0.55);
          tierGain = 0.82;
          decay = Math.max(MIN_DECAY_SECONDS, baseDecay);
          harmonicCount = Math.max(2, baseHarmonics);
        } else {
          frequency = baseFreq;
          tierGain = 0.62;
          decay = Math.max(MIN_DECAY_SECONDS, baseDecay * 0.85);
          harmonicCount = Math.max(1, baseHarmonics);
        }

        const osc = ctx.createOscillator();
        const tickGain = ctx.createGain();
        const wave = getPeriodicWave(ctx, harmonicCount);

        osc.setPeriodicWave(wave);
        osc.frequency.setValueAtTime(frequency, time);

        const attackEnd = time + 0.002;
        const decayEnd = Math.max(attackEnd + 0.005, time + decay);

        tickGain.gain.setValueAtTime(0.0001, time);
        tickGain.gain.linearRampToValueAtTime(tierGain, attackEnd);
        tickGain.gain.exponentialRampToValueAtTime(0.0001, decayEnd);

        osc.connect(tickGain);
        tickGain.connect(masterGain);

        osc.start(time);
        osc.stop(decayEnd + 0.005);
      }

      if (subTick === 0 && onBeatRef.current) {
        const delayMs = Math.max(0, (time - ctx.currentTime) * 1000);
        const beatToReport = beatIndex;

        const timeoutId = setTimeout(() => {
          beatTimeoutsRef.current.delete(timeoutId);
          onBeatRef.current?.(beatToReport);
        }, delayMs);

        beatTimeoutsRef.current.add(timeoutId);
      }
    },
    [getPeriodicWave]
  );

  const runSchedulerTick = useCallback(() => {
    const ctx = audioContextRef.current;
    if (!ctx || !isPlayingRef.current) return;

    if (nextNoteTimeRef.current < ctx.currentTime - STALE_CLOCK_THRESHOLD_SECONDS) {
      nextNoteTimeRef.current = ctx.currentTime + 0.05;
    }

    while (nextNoteTimeRef.current < ctx.currentTime + SCHEDULE_AHEAD_SECONDS) {
      scheduleNote(nextNoteTimeRef.current, currentBeatRef.current, currentSubTickRef.current);
      advancePointer();
    }
  }, [scheduleNote, advancePointer]);

  const stopSchedulerLoop = useCallback(() => {
    if (workerRef.current) {
      workerRef.current.postMessage({ type: 'stop' });
    }
    if (fallbackTimerRef.current !== null) {
      clearTimeout(fallbackTimerRef.current);
      fallbackTimerRef.current = null;
    }
  }, []);

  const scheduleFallbackTick = useCallback(() => {
    if (fallbackTimerRef.current !== null) {
      clearTimeout(fallbackTimerRef.current);
    }

    fallbackTimerRef.current = setTimeout(() => {
      fallbackTimerRef.current = null;
      if (!isPlayingRef.current) return;
      runSchedulerTick();
      scheduleFallbackTick();
    }, LOOKAHEAD_MS);
  }, [runSchedulerTick]);

  const startSchedulerLoop = useCallback(() => {
    stopSchedulerLoop();

    if (workerRef.current && !workerUnavailableRef.current) {
      workerRef.current.postMessage({ type: 'start', intervalMs: LOOKAHEAD_MS });
      return;
    }

    scheduleFallbackTick();
  }, [stopSchedulerLoop, scheduleFallbackTick]);

  const runSchedulerTickRef = useRef(runSchedulerTick);
  useEffect(() => {
    runSchedulerTickRef.current = runSchedulerTick;
  }, [runSchedulerTick]);

  useEffect(() => {
    if (typeof Worker === 'undefined') {
      workerUnavailableRef.current = true;
      return;
    }

    let worker: Worker | null = null;
    try {
      worker = new Worker(new URL('../workers/metronomeWorker.ts', import.meta.url), {
        type: 'module'
      });

      worker.addEventListener('message', (event: MessageEvent<{ type: string }>) => {
        if (event.data?.type === 'tick') {
          runSchedulerTickRef.current();
        }
      });

      worker.addEventListener('error', (error) => {
        console.warn('Metronome worker failed; falling back to setTimeout:', error);
        workerUnavailableRef.current = true;
        if (workerRef.current === worker) {
          workerRef.current = null;
        }
        worker?.terminate();
        if (isPlayingRef.current) {
          scheduleFallbackTick();
        }
      });

      workerRef.current = worker;
      workerUnavailableRef.current = false;
    } catch (error) {
      console.warn('Failed to instantiate metronome worker; falling back to setTimeout:', error);
      workerUnavailableRef.current = true;
      workerRef.current = null;
    }

    return () => {
      if (worker) {
        worker.postMessage({ type: 'stop' });
        worker.terminate();
      }
      if (workerRef.current === worker) {
        workerRef.current = null;
      }
    };
  }, [scheduleFallbackTick]);

  const createMasterGain = useCallback((ctx: AudioContext): GainNode => {
    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(Math.max(0, volumeRef.current), ctx.currentTime);
    masterGain.connect(ctx.destination);
    return masterGain;
  }, []);

  const performOutputSync = useCallback(
    async (reason: OutputSyncReason): Promise<void> => {
      if (!audioContextRef.current && reason !== 'before-start') {
        return;
      }

      if (preferredOutputRef.current.id && preferredOutputRef.current.id !== 'default') {
        await audioOutputManager.ensureLoaded();
      }

      const resolved = audioOutputManager.resolveOutputDevice(
        preferredOutputRef.current.id,
        preferredOutputRef.current.label
      );

      if (!audioContextRef.current) {
        periodicWaveCacheRef.current.clear();
        const nextCtx = await createContextWithSink(resolved.sinkId);
        audioContextRef.current = nextCtx;
        masterGainRef.current = createMasterGain(nextCtx);
        appliedSinkIdRef.current = resolved.sinkId;
        lastDeviceStatusRef.current = resolved.status;
        return;
      }

      const ctx = audioContextRef.current;
      const currentSinkId = getContextSinkId(ctx);
      const reconnected =
        reason === 'devicechange' &&
        lastDeviceStatusRef.current === 'disconnected' &&
        (resolved.status === 'connected' || resolved.status === 'rebound-by-label');
      const needsSwitch =
        currentSinkId !== resolved.sinkId ||
        appliedSinkIdRef.current !== resolved.sinkId ||
        reconnected;

      lastDeviceStatusRef.current = resolved.status;

      if (!needsSwitch) {
        return;
      }

      // On non-reconnect manual switches, try setSinkId first before recycling.
      if (!reconnected && 'setSinkId' in ctx) {
        const switched = await setContextSinkId(ctx, resolved.sinkId);
        if (switched) {
          appliedSinkIdRef.current = resolved.sinkId;
          return;
        }
      }

      // Recycle AudioContext and ALWAYS clear periodicWaveCacheRef because
      // PeriodicWave objects are bound to the AudioContext that created them.
      clearPendingSuspend();
      clearPendingTimeouts();
      periodicWaveCacheRef.current.clear();

      const oldCtx = audioContextRef.current;
      masterGainRef.current = null;
      audioContextRef.current = null;

      const nextCtx = await createContextWithSink(resolved.sinkId);
      audioContextRef.current = nextCtx;
      masterGainRef.current = createMasterGain(nextCtx);
      appliedSinkIdRef.current = resolved.sinkId;

      if (oldCtx) {
        void oldCtx.close().catch((error) => {
          console.warn('Failed to close recycled metronome AudioContext:', error);
        });
      }

      // Seamlessly keep ticking on the newly plugged device if playing.
      if (isPlayingRef.current) {
        if (nextCtx.state === 'suspended') {
          await nextCtx.resume();
        }
        if (isPlayingRef.current && audioContextRef.current === nextCtx) {
          nextNoteTimeRef.current = nextCtx.currentTime + 0.05;
          runSchedulerTickRef.current();
        }
      }
    },
    [clearPendingSuspend, clearPendingTimeouts, createMasterGain]
  );

  const enqueueOutputSync = useCallback(
    (reason: OutputSyncReason): Promise<void> => {
      const next = outputSyncPromiseRef.current
        .catch(() => undefined)
        .then(() => performOutputSync(reason));
      outputSyncPromiseRef.current = next;
      return next;
    },
    [performOutputSync]
  );

  useEffect(() => {
    preferredOutputRef.current = {
      id: metronomeOutputDeviceId || 'default',
      label:
        !metronomeOutputDeviceId || metronomeOutputDeviceId === 'default'
          ? ''
          : (metronomeOutputDeviceLabel ?? '')
    };

    if (audioContextRef.current) {
      void enqueueOutputSync('config-change');
    }
  }, [metronomeOutputDeviceId, metronomeOutputDeviceLabel, enqueueOutputSync]);

  useEffect(() => {
    return audioOutputManager.subscribe((_devices, fromDeviceChange) => {
      if (!audioContextRef.current) return;
      void enqueueOutputSync(fromDeviceChange ? 'devicechange' : 'config-change');
    });
  }, [enqueueOutputSync]);

  const start = useCallback(async () => {
    if (isPlayingRef.current) return;

    const myToken = ++startTokenRef.current;
    isPlayingRef.current = true;
    clearPendingSuspend();

    try {
      await enqueueOutputSync('before-start');
      if (startTokenRef.current !== myToken || !isPlayingRef.current) return;

      const ctx = audioContextRef.current;
      if (!ctx) {
        isPlayingRef.current = false;
        setIsPlaying(false);
        return;
      }

      if (ctx.state === 'suspended') {
        await ctx.resume();
        if (startTokenRef.current !== myToken || !isPlayingRef.current) return;
      }

      const activeCtx = audioContextRef.current;
      if (!activeCtx) {
        isPlayingRef.current = false;
        setIsPlaying(false);
        return;
      }

      if (masterGainRef.current) {
        masterGainRef.current.gain.setTargetAtTime(
          Math.max(0, volumeRef.current),
          activeCtx.currentTime,
          VOLUME_RAMP_TIME_CONSTANT
        );
      }

      nextNoteTimeRef.current = activeCtx.currentTime + 0.05;
      currentBeatRef.current = 0;
      currentSubTickRef.current = 0;
      setIsPlaying(true);

      runSchedulerTick();
      startSchedulerLoop();
    } catch (error) {
      console.error('Failed to start metronome:', error);
      if (startTokenRef.current === myToken) {
        isPlayingRef.current = false;
        setIsPlaying(false);
        stopSchedulerLoop();
      }
    }
  }, [
    clearPendingSuspend,
    enqueueOutputSync,
    runSchedulerTick,
    startSchedulerLoop,
    stopSchedulerLoop
  ]);

  const stop = useCallback(() => {
    startTokenRef.current += 1;
    isPlayingRef.current = false;
    setIsPlaying(false);
    stopSchedulerLoop();
    clearPendingTimeouts();
    clearPendingSuspend();

    const ctx = audioContextRef.current;
    if (ctx && ctx.state === 'running') {
      // Allow the final scheduled click to decay naturally before suspending.
      suspendTimerRef.current = setTimeout(() => {
        suspendTimerRef.current = null;
        if (isPlayingRef.current || audioContextRef.current !== ctx) return;
        if (ctx.state === 'running') {
          void ctx.suspend().catch((error) => {
            console.warn('Failed to suspend idle metronome AudioContext:', error);
          });
        }
      }, STOP_SUSPEND_DELAY_MS);
    }
  }, [stopSchedulerLoop, clearPendingTimeouts, clearPendingSuspend]);

  useEffect(() => {
    const waveCache = periodicWaveCacheRef.current;

    return () => {
      startTokenRef.current += 1;
      isPlayingRef.current = false;
      stopSchedulerLoop();
      clearPendingSuspend();
      clearPendingTimeouts();
      waveCache.clear();
      masterGainRef.current = null;
      if (audioContextRef.current) {
        void audioContextRef.current.close();
        audioContextRef.current = null;
      }
    };
  }, [stopSchedulerLoop, clearPendingSuspend, clearPendingTimeouts]);

  const toggle = useCallback(() => {
    if (isPlayingRef.current) {
      stop();
    } else {
      void start();
    }
  }, [start, stop]);

  return { isPlaying, start, stop, toggle };
};
