export interface AudioOutputDevice {
  deviceId: string;
  label: string;
}

export type OutputDeviceStatus = 'default' | 'connected' | 'rebound-by-label' | 'disconnected';

export interface ResolvedOutputDevice {
  sinkId: string;
  status: OutputDeviceStatus;
  matchedDevice: AudioOutputDevice | null;
}

export type AudioContextWithSinkId = AudioContext & {
  sinkId?: string | { type: 'none' };
  setSinkId: (sinkId: string) => Promise<void>;
};

type AudioContextOptionsWithSinkId = AudioContextOptions & {
  sinkId?: string;
};

type WindowWithWebkitAudioContext = Window & {
  webkitAudioContext?: typeof AudioContext;
};

type DevicesListener = (devices: AudioOutputDevice[], fromDeviceChange: boolean) => void;

const DEVICE_CHANGE_DEBOUNCE_MS = 150;

export const getContextSinkId = (ctx: AudioContext): string => {
  const sinkId = (ctx as AudioContextWithSinkId).sinkId;
  return typeof sinkId === 'string' ? sinkId : '';
};

export const setContextSinkId = async (ctx: AudioContext, sinkId: string): Promise<boolean> => {
  if (!('setSinkId' in ctx)) {
    return sinkId === '';
  }

  const normalizedSinkId = !sinkId || sinkId === 'default' ? '' : sinkId;

  try {
    await (ctx as AudioContextWithSinkId).setSinkId(normalizedSinkId);
    if ('sinkId' in ctx) {
      return getContextSinkId(ctx) === normalizedSinkId;
    }
    return true;
  } catch (error) {
    console.warn('Failed to set audio output device:', error);
    return false;
  }
};

export const createContextWithSink = async (sinkId: string): Promise<AudioContext> => {
  const AudioContextCtor =
    window.AudioContext || (window as WindowWithWebkitAudioContext).webkitAudioContext;

  if (!AudioContextCtor) {
    throw new Error('AudioContext is not supported in this environment');
  }

  const normalizedSinkId = !sinkId || sinkId === 'default' ? '' : sinkId;

  if (normalizedSinkId) {
    try {
      const options: AudioContextOptionsWithSinkId = { sinkId: normalizedSinkId };
      return new AudioContextCtor(options);
    } catch {
      // Fallback for runtimes that reject sinkId in constructor options.
    }
  }

  const ctx = new AudioContextCtor();

  if (normalizedSinkId) {
    await setContextSinkId(ctx, normalizedSinkId);
  }

  return ctx;
};

const areDeviceListsEqual = (a: AudioOutputDevice[], b: AudioOutputDevice[]): boolean => {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i].deviceId !== b[i].deviceId || a[i].label !== b[i].label) {
      return false;
    }
  }
  return true;
};

const formatFallbackLabel = (deviceId: string): string => {
  return `Speaker (${deviceId.slice(0, 5)}...)`;
};

export const resolveOutputDevice = (
  preferredId: string | undefined,
  preferredLabel: string | undefined,
  devices: AudioOutputDevice[]
): ResolvedOutputDevice => {
  if (!preferredId || preferredId === 'default') {
    return {
      sinkId: '',
      status: 'default',
      matchedDevice: null
    };
  }

  const exactMatch = devices.find((device) => device.deviceId === preferredId);
  if (exactMatch) {
    return {
      sinkId: exactMatch.deviceId,
      status: 'connected',
      matchedDevice: exactMatch
    };
  }

  const normalizedPreferredLabel = preferredLabel?.trim().toLowerCase() ?? '';
  if (normalizedPreferredLabel.length > 0) {
    const labelMatch = devices.find(
      (device) => device.label.trim().toLowerCase() === normalizedPreferredLabel
    );
    if (labelMatch) {
      return {
        sinkId: labelMatch.deviceId,
        status: 'rebound-by-label',
        matchedDevice: labelMatch
      };
    }
  }

  return {
    sinkId: '',
    status: 'disconnected',
    matchedDevice: null
  };
};

class AudioOutputManager {
  private devices: AudioOutputDevice[] = [];
  private hasEnumerated = false;
  private inFlightRefresh: Promise<AudioOutputDevice[]> | null = null;
  private debounceTimer: ReturnType<typeof setTimeout> | null = null;
  private isListening = false;
  private readonly listeners = new Set<DevicesListener>();

  constructor() {
    this.startListening();
  }

  private startListening(): void {
    if (this.isListening) return;
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.addEventListener) return;

    this.isListening = true;
    navigator.mediaDevices.addEventListener('devicechange', this.handleDeviceChange);
  }

  private readonly handleDeviceChange = (): void => {
    if (this.debounceTimer !== null) {
      clearTimeout(this.debounceTimer);
    }

    this.debounceTimer = setTimeout(() => {
      this.debounceTimer = null;
      void this.performRefresh(true);
    }, DEVICE_CHANGE_DEBOUNCE_MS);
  };

  private notifyListeners(fromDeviceChange: boolean): void {
    for (const listener of this.listeners) {
      listener(this.devices, fromDeviceChange);
    }
  }

  async enumerateAudioOutputs(): Promise<AudioOutputDevice[]> {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) {
      return this.devices;
    }

    try {
      const allDevices = await navigator.mediaDevices.enumerateDevices();
      const rawOutputs = allDevices.filter((device) => device.kind === 'audiooutput');

      const realGroupIds = new Set<string>();
      for (const device of rawOutputs) {
        if (device.deviceId !== 'default' && device.deviceId !== 'communications') {
          if (device.groupId) {
            realGroupIds.add(device.groupId);
          }
        }
      }

      const outputs: AudioOutputDevice[] = [];
      for (const device of rawOutputs) {
        if (device.deviceId === 'default') continue;
        if (
          device.deviceId === 'communications' &&
          device.groupId &&
          realGroupIds.has(device.groupId)
        ) {
          continue;
        }

        outputs.push({
          deviceId: device.deviceId,
          label: device.label || formatFallbackLabel(device.deviceId)
        });
      }

      return outputs;
    } catch (error) {
      console.error('Failed to enumerate audio output devices:', error);
      return this.devices;
    }
  }

  private async performRefresh(fromDeviceChange: boolean): Promise<AudioOutputDevice[]> {
    if (this.inFlightRefresh) {
      const result = await this.inFlightRefresh;
      if (fromDeviceChange) {
        this.notifyListeners(true);
      }
      return result;
    }

    const promise = (async () => {
      const nextDevices = await this.enumerateAudioOutputs();
      const changed = !areDeviceListsEqual(this.devices, nextDevices);
      this.devices = nextDevices;
      this.hasEnumerated = true;

      if (changed || fromDeviceChange) {
        this.notifyListeners(fromDeviceChange);
      }

      return this.devices;
    })();

    this.inFlightRefresh = promise;

    try {
      return await promise;
    } finally {
      if (this.inFlightRefresh === promise) {
        this.inFlightRefresh = null;
      }
    }
  }

  getDevices(): AudioOutputDevice[] {
    if (!this.hasEnumerated && !this.inFlightRefresh) {
      void this.performRefresh(false);
    }
    return this.devices;
  }

  async ensureLoaded(): Promise<AudioOutputDevice[]> {
    if (this.hasEnumerated) {
      return this.devices;
    }
    return this.performRefresh(false);
  }

  refresh(): Promise<AudioOutputDevice[]> {
    return this.performRefresh(false);
  }

  resolveOutputDevice(preferredId?: string, preferredLabel?: string): ResolvedOutputDevice {
    return resolveOutputDevice(preferredId, preferredLabel, this.devices);
  }

  subscribe(listener: DevicesListener): () => void {
    this.startListening();
    this.listeners.add(listener);

    if (!this.hasEnumerated && !this.inFlightRefresh) {
      void this.performRefresh(false);
    }

    return () => {
      this.listeners.delete(listener);
    };
  }
}

export const audioOutputManager = new AudioOutputManager();
