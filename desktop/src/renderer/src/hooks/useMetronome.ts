import {
  BeatAccentLevel,
  getSecondsPerTick,
  ParsedMeter,
  parseTimeSignature
} from '@bgpads/shared';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_METRONOME_TIME_SIGNATURE } from '../../../constants';
import { useAppConfig } from './useAppConfig';

type AudioContextWithSinkId = AudioContext & {
  setSinkId: (sinkId: string) => Promise<void>;
};

type WindowWithWebkitAudioContext = Window & {
  webkitAudioContext?: typeof AudioContext;
};

const LOOKAHEAD_MS = 25.0;
const SCHEDULE_AHEAD_SECONDS = 0.1;
const STALE_CLOCK_THRESHOLD_SECONDS = 0.2;
const VOLUME_RAMP_TIME_CONSTANT = 0.015;
const MIN_DECAY_SECONDS = 0.015;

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

  const audioContextRef = useRef<AudioContext | null>(null);
  const masterGainRef = useRef<GainNode | null>(null);
  const periodicWaveCacheRef = useRef<Map<number, PeriodicWave>>(new Map());
  const nextNoteTimeRef = useRef<number>(0);
  const timerIDRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const beatTimeoutsRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());
  const currentBeatRef = useRef<number>(0);
  const currentSubTickRef = useRef<number>(0);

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

  const applyOutputDevice = useCallback((ctx: AudioContext, deviceId: string) => {
    if (!('setSinkId' in ctx)) return;
    const sinkId = !deviceId || deviceId === 'default' ? '' : deviceId;
    (ctx as AudioContextWithSinkId)
      .setSinkId(sinkId)
      .catch((err) => console.warn('Failed to set metronome output:', err));
  }, []);

  useEffect(() => {
    const ctx = audioContextRef.current;
    if (ctx) {
      applyOutputDevice(ctx, metronomeOutputDeviceId);
    }
  }, [metronomeOutputDeviceId, applyOutputDevice]);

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

  const scheduler = useCallback(() => {
    const ctx = audioContextRef.current;
    if (!ctx || !isPlayingRef.current) return;

    if (nextNoteTimeRef.current < ctx.currentTime - STALE_CLOCK_THRESHOLD_SECONDS) {
      nextNoteTimeRef.current = ctx.currentTime + 0.05;
    }

    while (nextNoteTimeRef.current < ctx.currentTime + SCHEDULE_AHEAD_SECONDS) {
      scheduleNote(nextNoteTimeRef.current, currentBeatRef.current, currentSubTickRef.current);
      advancePointer();
    }

    timerIDRef.current = setTimeout(scheduler, LOOKAHEAD_MS);
  }, [scheduleNote, advancePointer]);

  const ensureAudioGraph = useCallback((): AudioContext | null => {
    if (!audioContextRef.current) {
      const AudioContextCtor =
        window.AudioContext || (window as WindowWithWebkitAudioContext).webkitAudioContext;
      if (!AudioContextCtor) return null;
      audioContextRef.current = new AudioContextCtor();
    }

    const ctx = audioContextRef.current;

    if (!masterGainRef.current) {
      const masterGain = ctx.createGain();
      masterGain.gain.setValueAtTime(Math.max(0, volumeRef.current), ctx.currentTime);
      masterGain.connect(ctx.destination);
      masterGainRef.current = masterGain;
    }

    return ctx;
  }, []);

  const clearPendingTimeouts = useCallback(() => {
    beatTimeoutsRef.current.forEach((id) => clearTimeout(id));
    beatTimeoutsRef.current.clear();
  }, []);

  const start = useCallback(() => {
    if (isPlayingRef.current) return;

    const ctx = ensureAudioGraph();
    if (!ctx) return;

    if (ctx.state === 'suspended') {
      void ctx.resume();
    }

    applyOutputDevice(ctx, metronomeOutputDeviceId);

    if (masterGainRef.current) {
      masterGainRef.current.gain.setTargetAtTime(
        Math.max(0, volumeRef.current),
        ctx.currentTime,
        VOLUME_RAMP_TIME_CONSTANT
      );
    }

    nextNoteTimeRef.current = ctx.currentTime + 0.05;
    currentBeatRef.current = 0;
    currentSubTickRef.current = 0;
    isPlayingRef.current = true;
    setIsPlaying(true);

    scheduler();
  }, [ensureAudioGraph, applyOutputDevice, metronomeOutputDeviceId, scheduler]);

  const stop = useCallback(() => {
    isPlayingRef.current = false;
    setIsPlaying(false);
    if (timerIDRef.current !== null) {
      clearTimeout(timerIDRef.current);
      timerIDRef.current = null;
    }
    clearPendingTimeouts();
  }, [clearPendingTimeouts]);

  useEffect(() => {
    const waveCache = periodicWaveCacheRef.current;

    return () => {
      isPlayingRef.current = false;
      if (timerIDRef.current !== null) {
        clearTimeout(timerIDRef.current);
        timerIDRef.current = null;
      }
      clearPendingTimeouts();
      waveCache.clear();
      masterGainRef.current = null;
      if (audioContextRef.current) {
        void audioContextRef.current.close();
        audioContextRef.current = null;
      }
    };
  }, [clearPendingTimeouts]);

  const toggle = useCallback(() => {
    if (isPlayingRef.current) {
      stop();
    } else {
      start();
    }
  }, [start, stop]);

  return { isPlaying, start, stop, toggle };
};
