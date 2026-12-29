import { useCallback, useEffect, useState } from 'react';
import {
  audioOutputManager,
  resolveOutputDevice,
  type AudioOutputDevice,
  type ResolvedOutputDevice
} from '../audio/audioOutputManager';

export type AudioDevice = AudioOutputDevice;

const areListsEqual = (a: AudioOutputDevice[], b: AudioOutputDevice[]): boolean => {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i].deviceId !== b[i].deviceId || a[i].label !== b[i].label) {
      return false;
    }
  }
  return true;
};

export const useAudioDevices = () => {
  const [devices, setDevices] = useState<AudioOutputDevice[]>(() =>
    audioOutputManager.getDevices()
  );

  useEffect(() => {
    const unsubscribe = audioOutputManager.subscribe((nextDevices) => {
      setDevices((prev) => (areListsEqual(prev, nextDevices) ? prev : nextDevices));
    });

    const current = audioOutputManager.getDevices();
    setDevices((prev) => (areListsEqual(prev, current) ? prev : current));

    return unsubscribe;
  }, []);

  const refresh = useCallback(async () => {
    const nextDevices = await audioOutputManager.refresh();
    setDevices((prev) => (areListsEqual(prev, nextDevices) ? prev : nextDevices));
    return nextDevices;
  }, []);

  const resolve = useCallback(
    (preferredId?: string, preferredLabel?: string): ResolvedOutputDevice => {
      return resolveOutputDevice(preferredId, preferredLabel, devices);
    },
    [devices]
  );

  return {
    devices,
    refresh,
    resolveOutputDevice: resolve
  };
};
