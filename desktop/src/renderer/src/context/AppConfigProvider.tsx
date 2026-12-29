import {
  BeatAccentLevel,
  buildAccentLevelsFromGroups,
  DEFAULT_BPM,
  DEFAULT_METRONOME_PULSE_MODE,
  DEFAULT_METRONOME_SUBDIVISION,
  deriveLegacyBeatAccents,
  isValidBeatAccentLevels,
  isValidPulseMode,
  isValidSubdivision,
  MetronomePulseMode,
  MetronomeSubdivision,
  migrateBeatAccentsToLevels,
  parseTimeSignature,
  resolveBeatAccentLevels,
  resolveMetronomeGrouping
} from '@bgpads/shared';
import { AppConfig, AudioTrack } from '@renderer/types';
import {
  type Dispatch,
  type ReactNode,
  type SetStateAction,
  useCallback,
  useEffect,
  useRef,
  useState
} from 'react';
import {
  DEFAULT_CROSSFADE_DURATION,
  DEFAULT_LANGUAGE,
  DEFAULT_METRONOME_ACCENT_DECAY,
  DEFAULT_METRONOME_ACCENT_FREQUENCY,
  DEFAULT_METRONOME_ACCENT_HARMONIC_COUNT,
  DEFAULT_METRONOME_COLOR,
  DEFAULT_METRONOME_DECAY,
  DEFAULT_METRONOME_FREQUENCY,
  DEFAULT_METRONOME_HARMONIC_COUNT,
  DEFAULT_METRONOME_TIME_SIGNATURE,
  DEFAULT_METRONOME_VOLUME,
  DEFAULT_THEME
} from '../../../constants';
import { Language, Theme } from '../../../types';
import AppConfigContext, { AppConfigContextValue } from './AppConfigContext';

interface AppConfigProviderProps {
  children: ReactNode;
}

const DEFAULT_PARSED_METER = parseTimeSignature(DEFAULT_METRONOME_TIME_SIGNATURE);

const createDefaultConfig = (): AppConfig => {
  const defaultAccentLevels = [...DEFAULT_PARSED_METER.defaultAccentLevels];
  return {
    theme: DEFAULT_THEME,
    language: DEFAULT_LANGUAGE,
    fadeOutDuration: DEFAULT_CROSSFADE_DURATION,
    autoAssignPositionBasedShortcuts: false,
    tracks: [],
    tracksOutputDeviceId: 'default',
    tracksOutputDeviceLabel: '',
    bpm: DEFAULT_BPM,
    timeSignature: DEFAULT_PARSED_METER.timeSignature,
    metronomeColor: DEFAULT_METRONOME_COLOR,
    metronomeVolume: DEFAULT_METRONOME_VOLUME,
    metronomeShortcut: null,
    metronomeFrequency: DEFAULT_METRONOME_FREQUENCY,
    metronomeDecay: DEFAULT_METRONOME_DECAY,
    metronomeHarmonicCount: DEFAULT_METRONOME_HARMONIC_COUNT,
    beatAccentLevels: defaultAccentLevels,
    beatAccents: deriveLegacyBeatAccents(defaultAccentLevels),
    metronomeSubdivision: DEFAULT_METRONOME_SUBDIVISION,
    metronomePulseMode: DEFAULT_METRONOME_PULSE_MODE,
    metronomeGrouping: [...DEFAULT_PARSED_METER.defaultGrouping],
    metronomeAccentFrequency: DEFAULT_METRONOME_ACCENT_FREQUENCY,
    metronomeAccentDecay: DEFAULT_METRONOME_ACCENT_DECAY,
    metronomeAccentHarmonicCount: DEFAULT_METRONOME_ACCENT_HARMONIC_COUNT,
    metronomeOutputDeviceId: 'default',
    metronomeOutputDeviceLabel: ''
  };
};

const AppConfigProvider = ({ children }: AppConfigProviderProps) => {
  const [isLoading, setIsLoading] = useState(true);
  const [theme, setTheme] = useState<Theme>(DEFAULT_THEME);
  const [language, setLanguage] = useState<Language>(DEFAULT_LANGUAGE);

  const [fadeOutDuration, setFadeOutDuration] = useState(DEFAULT_CROSSFADE_DURATION);
  const [tonalPadBankPath, setTonalPadBankPath] = useState<string | undefined>();
  const [autoAssignPositionBasedShortcuts, setAutoAssignPositionBasedShortcuts] = useState(false);
  const [tracks, setTracks] = useState<AudioTrack[]>([]);
  const [tracksOutputDeviceId, setTracksOutputDeviceId] = useState<string>('default');
  const [tracksOutputDeviceLabel, setTracksOutputDeviceLabel] = useState<string>('');

  const [bpm, setBpm] = useState(DEFAULT_BPM);
  const [timeSignature, setTimeSignature] = useState<string>(DEFAULT_PARSED_METER.timeSignature);
  const [metronomeColor, setMetronomeColor] = useState<string>(DEFAULT_METRONOME_COLOR);
  const [metronomeVolume, setMetronomeVolume] = useState(DEFAULT_METRONOME_VOLUME);
  const [metronomeShortcut, setMetronomeShortcut] = useState<string | null>(null);
  const [metronomeFrequency, setMetronomeFrequency] = useState(DEFAULT_METRONOME_FREQUENCY);
  const [metronomeDecay, setMetronomeDecay] = useState(DEFAULT_METRONOME_DECAY);
  const [metronomeHarmonicCount, setMetronomeHarmonicCount] = useState(
    DEFAULT_METRONOME_HARMONIC_COUNT
  );

  const [beatAccentLevels, setBeatAccentLevels] = useState<BeatAccentLevel[]>(() => [
    ...DEFAULT_PARSED_METER.defaultAccentLevels
  ]);
  const [beatAccents, setBeatAccents] = useState<number[]>(() =>
    deriveLegacyBeatAccents(DEFAULT_PARSED_METER.defaultAccentLevels)
  );
  const [metronomeSubdivision, setMetronomeSubdivision] = useState<MetronomeSubdivision>(
    DEFAULT_METRONOME_SUBDIVISION
  );
  const [metronomePulseMode, setMetronomePulseMode] = useState<MetronomePulseMode>(
    DEFAULT_METRONOME_PULSE_MODE
  );
  const [metronomeGrouping, setMetronomeGrouping] = useState<number[]>(() => [
    ...DEFAULT_PARSED_METER.defaultGrouping
  ]);
  const [metronomeAccentFrequency, setMetronomeAccentFrequency] = useState(
    DEFAULT_METRONOME_ACCENT_FREQUENCY
  );
  const [metronomeAccentDecay, setMetronomeAccentDecay] = useState(DEFAULT_METRONOME_ACCENT_DECAY);
  const [metronomeAccentHarmonicCount, setMetronomeAccentHarmonicCount] = useState(
    DEFAULT_METRONOME_ACCENT_HARMONIC_COUNT
  );
  const [metronomeOutputDeviceId, setMetronomeOutputDeviceId] = useState<string>('default');
  const [metronomeOutputDeviceLabel, setMetronomeOutputDeviceLabel] = useState<string>('');

  const configRef = useRef<AppConfig | null>(null);
  const saveQueueRef = useRef<Promise<void>>(Promise.resolve());

  const applyHydratedConfig = useCallback((rawConfig: AppConfig) => {
    const parsedMeter = parseTimeSignature(
      rawConfig.timeSignature || DEFAULT_METRONOME_TIME_SIGNATURE
    );
    const resolvedTimeSignature = parsedMeter.timeSignature;
    const resolvedGrouping = resolveMetronomeGrouping(
      rawConfig.metronomeGrouping,
      resolvedTimeSignature
    );
    const resolvedAccentLevels = resolveBeatAccentLevels(
      rawConfig.beatAccentLevels,
      rawConfig.beatAccents,
      resolvedTimeSignature
    );
    const resolvedLegacyAccents = deriveLegacyBeatAccents(resolvedAccentLevels);
    const resolvedSubdivision: MetronomeSubdivision = isValidSubdivision(
      rawConfig.metronomeSubdivision
    )
      ? rawConfig.metronomeSubdivision
      : DEFAULT_METRONOME_SUBDIVISION;
    const resolvedPulseMode: MetronomePulseMode = isValidPulseMode(rawConfig.metronomePulseMode)
      ? rawConfig.metronomePulseMode
      : DEFAULT_METRONOME_PULSE_MODE;

    const normalizedConfig: AppConfig = {
      ...rawConfig,
      timeSignature: resolvedTimeSignature,
      metronomeGrouping: resolvedGrouping,
      beatAccentLevels: resolvedAccentLevels,
      beatAccents: resolvedLegacyAccents,
      metronomeSubdivision: resolvedSubdivision,
      metronomePulseMode: resolvedPulseMode
    };

    configRef.current = normalizedConfig;

    if (normalizedConfig.theme) {
      setTheme(normalizedConfig.theme);
    }
    if (normalizedConfig.language) {
      setLanguage(normalizedConfig.language);
    }

    if (normalizedConfig.fadeOutDuration !== undefined) {
      setFadeOutDuration(normalizedConfig.fadeOutDuration);
    }
    if (normalizedConfig.autoAssignPositionBasedShortcuts !== undefined) {
      setAutoAssignPositionBasedShortcuts(normalizedConfig.autoAssignPositionBasedShortcuts);
    }
    if (Array.isArray(normalizedConfig.tracks)) {
      setTracks(normalizedConfig.tracks);
    }
    if (normalizedConfig.tracksOutputDeviceId) {
      setTracksOutputDeviceId(normalizedConfig.tracksOutputDeviceId);
    }
    setTracksOutputDeviceLabel(
      normalizedConfig.tracksOutputDeviceId === 'default'
        ? ''
        : (normalizedConfig.tracksOutputDeviceLabel ?? '')
    );
    setTonalPadBankPath(normalizedConfig.tonalPadBankPath);

    if (normalizedConfig.bpm) {
      setBpm(normalizedConfig.bpm);
    }
    setTimeSignature(resolvedTimeSignature);
    if (normalizedConfig.metronomeColor) {
      setMetronomeColor(normalizedConfig.metronomeColor);
    }
    if (normalizedConfig.metronomeVolume !== undefined) {
      setMetronomeVolume(normalizedConfig.metronomeVolume);
    }
    if (normalizedConfig.metronomeShortcut !== undefined) {
      setMetronomeShortcut(normalizedConfig.metronomeShortcut);
    }
    if (normalizedConfig.metronomeFrequency !== undefined) {
      setMetronomeFrequency(normalizedConfig.metronomeFrequency);
    }
    if (normalizedConfig.metronomeDecay !== undefined) {
      setMetronomeDecay(normalizedConfig.metronomeDecay);
    }
    if (normalizedConfig.metronomeHarmonicCount !== undefined) {
      setMetronomeHarmonicCount(normalizedConfig.metronomeHarmonicCount);
    }

    setBeatAccentLevels(resolvedAccentLevels);
    setBeatAccents(resolvedLegacyAccents);
    setMetronomeSubdivision(resolvedSubdivision);
    setMetronomePulseMode(resolvedPulseMode);
    setMetronomeGrouping(resolvedGrouping);

    if (normalizedConfig.metronomeAccentFrequency !== undefined) {
      setMetronomeAccentFrequency(normalizedConfig.metronomeAccentFrequency);
    }
    if (normalizedConfig.metronomeAccentDecay !== undefined) {
      setMetronomeAccentDecay(normalizedConfig.metronomeAccentDecay);
    }
    if (normalizedConfig.metronomeAccentHarmonicCount !== undefined) {
      setMetronomeAccentHarmonicCount(normalizedConfig.metronomeAccentHarmonicCount);
    }
    if (normalizedConfig.metronomeOutputDeviceId) {
      setMetronomeOutputDeviceId(normalizedConfig.metronomeOutputDeviceId);
    }
    setMetronomeOutputDeviceLabel(
      normalizedConfig.metronomeOutputDeviceId === 'default'
        ? ''
        : (normalizedConfig.metronomeOutputDeviceLabel ?? '')
    );
  }, []);

  useEffect(() => {
    const init = async () => {
      const config = (await window.api.loadConfig()) as AppConfig | null;
      if (config) {
        applyHydratedConfig(config);
      } else {
        configRef.current = createDefaultConfig();
      }
      setIsLoading(false);
    };
    init();

    // Listen for settings changes from other windows
    const removeSettingsChangedListener = window.electron.ipcRenderer.on(
      'settings-changed',
      (_event, newConfig: AppConfig) => {
        applyHydratedConfig(newConfig);
      }
    );

    return () => {
      removeSettingsChangedListener?.();
    };
  }, [applyHydratedConfig]);

  // Apply theme globally
  useEffect(() => {
    document.body.className = theme;
  }, [theme]);

  const updateConfig = useCallback(async (updates: Partial<AppConfig>): Promise<void> => {
    if (!configRef.current) {
      configRef.current = createDefaultConfig();
    }

    const prevConfig = configRef.current;
    const prevMeter = parseTimeSignature(
      prevConfig.timeSignature || DEFAULT_METRONOME_TIME_SIGNATURE
    );

    const normalizedUpdates: Partial<AppConfig> = { ...updates };

    const targetMeter =
      updates.timeSignature !== undefined ? parseTimeSignature(updates.timeSignature) : prevMeter;
    const meterChanged = targetMeter.timeSignature !== prevMeter.timeSignature;

    if (updates.timeSignature !== undefined) {
      normalizedUpdates.timeSignature = targetMeter.timeSignature;

      const nextGrouping =
        updates.metronomeGrouping !== undefined
          ? resolveMetronomeGrouping(updates.metronomeGrouping, targetMeter.timeSignature)
          : meterChanged
            ? [...targetMeter.defaultGrouping]
            : resolveMetronomeGrouping(prevConfig.metronomeGrouping, targetMeter.timeSignature);

      normalizedUpdates.metronomeGrouping = nextGrouping;

      let nextAccentLevels: BeatAccentLevel[];
      if (
        updates.beatAccentLevels !== undefined &&
        isValidBeatAccentLevels(updates.beatAccentLevels, targetMeter.numerator)
      ) {
        nextAccentLevels = [...updates.beatAccentLevels];
      } else if (meterChanged || updates.metronomeGrouping !== undefined) {
        nextAccentLevels = buildAccentLevelsFromGroups(nextGrouping);
      } else {
        nextAccentLevels = resolveBeatAccentLevels(
          prevConfig.beatAccentLevels,
          prevConfig.beatAccents,
          targetMeter.timeSignature
        );
      }

      normalizedUpdates.beatAccentLevels = nextAccentLevels;
      normalizedUpdates.beatAccents = deriveLegacyBeatAccents(nextAccentLevels);
    } else if (updates.metronomeGrouping !== undefined) {
      const nextGrouping = resolveMetronomeGrouping(
        updates.metronomeGrouping,
        targetMeter.timeSignature
      );
      normalizedUpdates.metronomeGrouping = nextGrouping;

      const nextAccentLevels =
        updates.beatAccentLevels !== undefined &&
        isValidBeatAccentLevels(updates.beatAccentLevels, targetMeter.numerator)
          ? [...updates.beatAccentLevels]
          : buildAccentLevelsFromGroups(nextGrouping);

      normalizedUpdates.beatAccentLevels = nextAccentLevels;
      normalizedUpdates.beatAccents = deriveLegacyBeatAccents(nextAccentLevels);
    } else if (updates.beatAccentLevels !== undefined) {
      const nextAccentLevels = resolveBeatAccentLevels(
        updates.beatAccentLevels,
        prevConfig.beatAccents,
        targetMeter.timeSignature
      );
      normalizedUpdates.beatAccentLevels = nextAccentLevels;
      normalizedUpdates.beatAccents = deriveLegacyBeatAccents(nextAccentLevels);
    } else if (updates.beatAccents !== undefined) {
      const nextAccentLevels = migrateBeatAccentsToLevels(
        updates.beatAccents,
        targetMeter.timeSignature
      );
      normalizedUpdates.beatAccentLevels = nextAccentLevels;
      normalizedUpdates.beatAccents = deriveLegacyBeatAccents(nextAccentLevels);
    }

    if (updates.metronomeSubdivision !== undefined) {
      normalizedUpdates.metronomeSubdivision = isValidSubdivision(updates.metronomeSubdivision)
        ? updates.metronomeSubdivision
        : DEFAULT_METRONOME_SUBDIVISION;
    }

    if (updates.metronomePulseMode !== undefined) {
      normalizedUpdates.metronomePulseMode = isValidPulseMode(updates.metronomePulseMode)
        ? updates.metronomePulseMode
        : DEFAULT_METRONOME_PULSE_MODE;
    }

    const newConfig: AppConfig = {
      ...prevConfig,
      ...normalizedUpdates
    };
    configRef.current = newConfig;

    if (normalizedUpdates.theme !== undefined) {
      setTheme(normalizedUpdates.theme);
    }
    if (normalizedUpdates.language !== undefined) {
      setLanguage(normalizedUpdates.language);
    }

    if (normalizedUpdates.fadeOutDuration !== undefined) {
      setFadeOutDuration(normalizedUpdates.fadeOutDuration);
    }
    if (normalizedUpdates.autoAssignPositionBasedShortcuts !== undefined) {
      setAutoAssignPositionBasedShortcuts(normalizedUpdates.autoAssignPositionBasedShortcuts);
    }
    if (normalizedUpdates.tracks !== undefined) {
      setTracks(normalizedUpdates.tracks);
    }
    if (normalizedUpdates.tracksOutputDeviceId !== undefined) {
      setTracksOutputDeviceId(normalizedUpdates.tracksOutputDeviceId);
    }
    if ('tracksOutputDeviceLabel' in normalizedUpdates) {
      setTracksOutputDeviceLabel(normalizedUpdates.tracksOutputDeviceLabel ?? '');
    }
    if ('tonalPadBankPath' in normalizedUpdates) {
      setTonalPadBankPath(normalizedUpdates.tonalPadBankPath);
    }

    if (normalizedUpdates.bpm !== undefined) {
      setBpm(normalizedUpdates.bpm);
    }
    if (normalizedUpdates.timeSignature !== undefined) {
      setTimeSignature(normalizedUpdates.timeSignature);
    }
    if (normalizedUpdates.metronomeColor !== undefined) {
      setMetronomeColor(normalizedUpdates.metronomeColor);
    }
    if (normalizedUpdates.metronomeVolume !== undefined) {
      setMetronomeVolume(normalizedUpdates.metronomeVolume);
    }
    if (normalizedUpdates.metronomeShortcut !== undefined) {
      setMetronomeShortcut(normalizedUpdates.metronomeShortcut);
    }
    if (normalizedUpdates.metronomeFrequency !== undefined) {
      setMetronomeFrequency(normalizedUpdates.metronomeFrequency);
    }
    if (normalizedUpdates.metronomeDecay !== undefined) {
      setMetronomeDecay(normalizedUpdates.metronomeDecay);
    }
    if (normalizedUpdates.metronomeHarmonicCount !== undefined) {
      setMetronomeHarmonicCount(normalizedUpdates.metronomeHarmonicCount);
    }

    if (normalizedUpdates.beatAccentLevels !== undefined) {
      setBeatAccentLevels(normalizedUpdates.beatAccentLevels);
    }
    if (normalizedUpdates.beatAccents !== undefined) {
      setBeatAccents(normalizedUpdates.beatAccents);
    }
    if (normalizedUpdates.metronomeSubdivision !== undefined) {
      setMetronomeSubdivision(normalizedUpdates.metronomeSubdivision);
    }
    if (normalizedUpdates.metronomePulseMode !== undefined) {
      setMetronomePulseMode(normalizedUpdates.metronomePulseMode);
    }
    if (normalizedUpdates.metronomeGrouping !== undefined) {
      setMetronomeGrouping(normalizedUpdates.metronomeGrouping);
    }
    if (normalizedUpdates.metronomeAccentFrequency !== undefined) {
      setMetronomeAccentFrequency(normalizedUpdates.metronomeAccentFrequency);
    }
    if (normalizedUpdates.metronomeAccentDecay !== undefined) {
      setMetronomeAccentDecay(normalizedUpdates.metronomeAccentDecay);
    }
    if (normalizedUpdates.metronomeAccentHarmonicCount !== undefined) {
      setMetronomeAccentHarmonicCount(normalizedUpdates.metronomeAccentHarmonicCount);
    }
    if (normalizedUpdates.metronomeOutputDeviceId !== undefined) {
      setMetronomeOutputDeviceId(normalizedUpdates.metronomeOutputDeviceId);
    }
    if ('metronomeOutputDeviceLabel' in normalizedUpdates) {
      setMetronomeOutputDeviceLabel(normalizedUpdates.metronomeOutputDeviceLabel ?? '');
    }

    // Serializamos las escrituras para que nunca puedan terminar fuera de orden.
    const snapshot = newConfig;

    saveQueueRef.current = saveQueueRef.current
      .then(async () => {
        await window.api.saveConfig(snapshot);

        await window.electron.ipcRenderer.invoke('broadcast-settings-change', snapshot);
      })
      .catch((error) => {
        console.error('Failed to save app config:', error);
      });

    await saveQueueRef.current;
  }, []);

  const updateTracks: Dispatch<SetStateAction<AudioTrack[]>> = useCallback(
    (action) => {
      const currentTracks = configRef.current?.tracks ?? [];

      const nextTracks = typeof action === 'function' ? action(currentTracks) : action;

      updateConfig({
        tracks: nextTracks
      });
    },
    [updateConfig]
  );

  const value: AppConfigContextValue = {
    isLoading,
    theme,
    language,

    fadeOutDuration,
    tonalPadBankPath,
    autoAssignPositionBasedShortcuts,
    tracks,
    tracksOutputDeviceId,
    tracksOutputDeviceLabel,

    bpm,
    timeSignature,
    metronomeVolume,
    metronomeColor,
    metronomeShortcut,
    metronomeFrequency,
    metronomeDecay,
    metronomeHarmonicCount,

    beatAccents,
    beatAccentLevels,
    metronomeSubdivision,
    metronomePulseMode,
    metronomeGrouping,
    metronomeAccentFrequency,
    metronomeAccentDecay,
    metronomeAccentHarmonicCount,
    metronomeOutputDeviceId,
    metronomeOutputDeviceLabel,

    updateConfig,
    setTheme: (t) => updateConfig({ theme: t }),
    setLanguage: (l) => updateConfig({ language: l }),

    setFadeOutDuration: (d) => updateConfig({ fadeOutDuration: d }),
    setTonalPadBankPath: (path) => updateConfig({ tonalPadBankPath: path }),
    setAutoAssignPositionBasedShortcuts: (a) =>
      updateConfig({ autoAssignPositionBasedShortcuts: a }),
    setTracks: updateTracks,
    setTracksOutputDeviceId: (id) =>
      updateConfig({
        tracksOutputDeviceId: id,
        ...(id === 'default' ? { tracksOutputDeviceLabel: '' } : {})
      }),
    setTracksOutputDevice: (id, label) =>
      updateConfig({
        tracksOutputDeviceId: id,
        tracksOutputDeviceLabel: !id || id === 'default' ? '' : (label ?? '')
      }),

    setBpm: (b) => updateConfig({ bpm: b }),
    setTimeSignature: (ts) => updateConfig({ timeSignature: ts }),
    setMetronomeColor: (c) => updateConfig({ metronomeColor: c }),
    setMetronomeVolume: (v) => updateConfig({ metronomeVolume: v }),
    setMetronomeShortcut: (s) => updateConfig({ metronomeShortcut: s }),
    setMetronomeFrequency: (f) => updateConfig({ metronomeFrequency: f }),
    setMetronomeDecay: (d) => updateConfig({ metronomeDecay: d }),
    setMetronomeHarmonicCount: (h) => updateConfig({ metronomeHarmonicCount: h }),

    setBeatAccents: (a) => updateConfig({ beatAccents: a }),
    setBeatAccentLevels: (levels) => updateConfig({ beatAccentLevels: levels }),
    setMetronomeSubdivision: (subdivision) => updateConfig({ metronomeSubdivision: subdivision }),
    setMetronomePulseMode: (pulseMode) => updateConfig({ metronomePulseMode: pulseMode }),
    setMetronomeGrouping: (grouping) => updateConfig({ metronomeGrouping: grouping }),
    setMetronomeAccentFrequency: (f) => updateConfig({ metronomeAccentFrequency: f }),
    setMetronomeAccentDecay: (d) => updateConfig({ metronomeAccentDecay: d }),
    setMetronomeAccentHarmonicCount: (h) => updateConfig({ metronomeAccentHarmonicCount: h }),
    setMetronomeOutputDeviceId: (id) =>
      updateConfig({
        metronomeOutputDeviceId: id,
        ...(id === 'default' ? { metronomeOutputDeviceLabel: '' } : {})
      }),
    setMetronomeOutputDevice: (id, label) =>
      updateConfig({
        metronomeOutputDeviceId: id,
        metronomeOutputDeviceLabel: !id || id === 'default' ? '' : (label ?? '')
      })
  };

  return <AppConfigContext.Provider value={value}>{children}</AppConfigContext.Provider>;
};

export default AppConfigProvider;
