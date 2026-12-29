import { useCallback, useEffect, useRef, useState } from 'react';
import { resolveAudioSource } from '../audio/AudioSource';
import { playbackProgressStore } from '../audio/playbackProgressStore';
import { audioEngine } from '../engine/AudioEngine';
import { AudioTrack } from '../types';

interface UseAudioPlayerOptions {
  tracksOutputDeviceId?: string;
  tracksOutputDeviceLabel?: string;
  tonalPadBankPath?: string;
}

export type AudioPlayResult =
  { ok: true; status: 'played' | 'stopped' | 'superseded' } | { ok: false; error: unknown };

export const useAudioPlayer = ({
  tracksOutputDeviceId,
  tracksOutputDeviceLabel,
  tonalPadBankPath
}: UseAudioPlayerOptions) => {
  const [loadingTrackIds, setLoadingTrackIds] = useState<Set<string>>(new Set());
  const [isPlaying, setIsPlaying] = useState<string | null>(null);
  const [fadeOutDuration, setFadeOutDuration] = useState(2);
  const [fadingOutTrackId, setFadingOutTrackId] = useState<string | null>(null);
  const [fadeOutStartedAt, setFadeOutStartedAt] = useState<number | null>(null);
  const [duration, setDuration] = useState(0);

  const fadeOutTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const startTimeRef = useRef<number>(0);
  const durationRef = useRef<number>(0);
  const isLoopingRef = useRef<boolean>(false);
  const animFrameRef = useRef<number | null>(null);

  const isPlayingRef = useRef<string | null>(null);
  const playingAudioKeyRef = useRef<string | null>(null);

  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  const cancelProgressFrame = useCallback(() => {
    if (animFrameRef.current !== null) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
  }, []);

  const updateProgress = useCallback(() => {
    animFrameRef.current = null;

    if (document.hidden || !startTimeRef.current || !durationRef.current) {
      return;
    }

    const elapsed = performance.now() / 1000 - startTimeRef.current;
    const loopPosition = isLoopingRef.current
      ? elapsed % durationRef.current
      : Math.min(elapsed, durationRef.current);
    const progress = Math.min(loopPosition / durationRef.current, 1);

    playbackProgressStore.setSnapshot({
      playingTrackId: isPlayingRef.current,
      progress,
      currentTime: loopPosition,
      duration: durationRef.current
    });

    if (isLoopingRef.current || progress < 1) {
      animFrameRef.current = requestAnimationFrame(updateProgress);
    }
  }, []);

  const startProgressTracking = useCallback(
    (trackId: string, audioDuration: number, loop = false) => {
      cancelProgressFrame();

      startTimeRef.current = performance.now() / 1000;
      durationRef.current = audioDuration;
      isLoopingRef.current = loop;

      setDuration(audioDuration);
      playbackProgressStore.setSnapshot({
        playingTrackId: trackId,
        progress: 0,
        currentTime: 0,
        duration: audioDuration
      });

      if (!document.hidden) {
        animFrameRef.current = requestAnimationFrame(updateProgress);
      }
    },
    [cancelProgressFrame, updateProgress]
  );

  const stopProgressTracking = useCallback(() => {
    cancelProgressFrame();

    startTimeRef.current = 0;
    durationRef.current = 0;
    isLoopingRef.current = false;

    setDuration(0);
    playbackProgressStore.reset();
  }, [cancelProgressFrame]);

  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.hidden) {
        cancelProgressFrame();
        return;
      }

      if (isPlayingRef.current && startTimeRef.current && durationRef.current) {
        const elapsed = performance.now() / 1000 - startTimeRef.current;
        const loopPosition = isLoopingRef.current
          ? elapsed % durationRef.current
          : Math.min(elapsed, durationRef.current);
        const progress = Math.min(loopPosition / durationRef.current, 1);

        playbackProgressStore.setSnapshot({
          playingTrackId: isPlayingRef.current,
          progress,
          currentTime: loopPosition,
          duration: durationRef.current
        });

        if (isLoopingRef.current || progress < 1) {
          cancelProgressFrame();
          animFrameRef.current = requestAnimationFrame(updateProgress);
        }
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [cancelProgressFrame, updateProgress]);

  useEffect(() => {
    void audioEngine.setOutputDevice(tracksOutputDeviceId, tracksOutputDeviceLabel);
  }, [tracksOutputDeviceId, tracksOutputDeviceLabel]);

  useEffect(() => {
    const unsubscribe = audioEngine.onEnded(() => {
      if (isPlayingRef.current === null) return;

      setIsPlaying(null);
      isPlayingRef.current = null;
      playingAudioKeyRef.current = null;
      stopProgressTracking();
    });

    return unsubscribe;
  }, [stopProgressTracking]);

  // Cleanup UI resources on unmount.
  useEffect(() => {
    return () => {
      cancelProgressFrame();

      if (fadeOutTimerRef.current) {
        clearTimeout(fadeOutTimerRef.current);
      }
    };
  }, [cancelProgressFrame]);

  const preload = useCallback(
    async (track: AudioTrack) => {
      const resolved = await resolveAudioSource(track.source, {
        tonalPadBankPath
      });

      const isCached = audioEngine.hasCached(resolved.key);
      if (!isCached) {
        setLoadingTrackIds((previous) => {
          const next = new Set(previous);
          next.add(track.id);
          return next;
        });
      }

      try {
        await audioEngine.preload(resolved.key, resolved.path);

        return resolved.key;
      } catch (error) {
        console.error(`Failed to preload track ${track.name}:`, error);
        throw error;
      } finally {
        if (!isCached) {
          setLoadingTrackIds((previous) => {
            const next = new Set(previous);
            next.delete(track.id);
            return next;
          });
        }
      }
    },
    [tonalPadBankPath]
  );

  const stop = useCallback(() => {
    audioEngine.stop(fadeOutDuration);

    const trackId = isPlayingRef.current;
    if (trackId) {
      setFadingOutTrackId(trackId);
      setFadeOutStartedAt(Date.now());

      if (fadeOutTimerRef.current) {
        clearTimeout(fadeOutTimerRef.current);
      }

      fadeOutTimerRef.current = setTimeout(() => {
        setFadingOutTrackId(null);
        setFadeOutStartedAt(null);
        fadeOutTimerRef.current = null;
      }, fadeOutDuration * 1000);
    }

    setIsPlaying(null);
    isPlayingRef.current = null;
    playingAudioKeyRef.current = null;

    stopProgressTracking();
  }, [fadeOutDuration, stopProgressTracking]);

  const play = useCallback(
    async (track: AudioTrack): Promise<AudioPlayResult> => {
      const previousTrackId = isPlayingRef.current;

      try {
        const resolved = await resolveAudioSource(track.source, {
          tonalPadBankPath
        });

        if (isPlayingRef.current === track.id && playingAudioKeyRef.current === resolved.key) {
          stop();
          return { ok: true, status: 'stopped' };
        }

        stopProgressTracking();

        const isCached = audioEngine.hasCached(resolved.key);
        if (!isCached) {
          setLoadingTrackIds((previous) => {
            const next = new Set(previous);
            next.add(track.id);
            return next;
          });
        }

        const buffer = await audioEngine.play(resolved.key, resolved.path, {
          volume: track.volume,
          fadeOutDuration,
          loop: Boolean(track.loop)
        });
        if (!buffer) {
          setLoadingTrackIds((previous) => {
            if (!previous.has(track.id)) {
              return previous;
            }

            const next = new Set(previous);
            next.delete(track.id);
            return next;
          });

          return { ok: true, status: 'superseded' };
        }

        // Preserve the current UI indication while the previous pad fades out.
        if (previousTrackId) {
          if (fadeOutTimerRef.current) {
            clearTimeout(fadeOutTimerRef.current);
          }

          setFadingOutTrackId(previousTrackId);
          setFadeOutStartedAt(Date.now());

          fadeOutTimerRef.current = setTimeout(() => {
            setFadingOutTrackId(null);
            setFadeOutStartedAt(null);
            fadeOutTimerRef.current = null;
          }, fadeOutDuration * 1000);
        }

        setLoadingTrackIds((previous) => {
          if (!previous.has(track.id)) {
            return previous;
          }

          const next = new Set(previous);
          next.delete(track.id);

          return next;
        });

        setIsPlaying(track.id);
        isPlayingRef.current = track.id;
        playingAudioKeyRef.current = resolved.key;

        startProgressTracking(track.id, buffer.duration, Boolean(track.loop));

        return { ok: true, status: 'played' };
      } catch (error) {
        console.error('Error playing audio:', error);

        setLoadingTrackIds((previous) => {
          if (!previous.has(track.id)) {
            return previous;
          }

          const next = new Set(previous);
          next.delete(track.id);
          return next;
        });

        return { ok: false, error };
      }
    },
    [fadeOutDuration, startProgressTracking, stop, stopProgressTracking, tonalPadBankPath]
  );

  const setVolume = useCallback((volume: number) => {
    audioEngine.setVolume(volume);
  }, []);

  const setLoop = useCallback(
    (loop: boolean) => {
      audioEngine.setLoop(loop);
      const wasLooping = isLoopingRef.current;
      isLoopingRef.current = loop;

      if (wasLooping && !loop && startTimeRef.current && durationRef.current) {
        const now = performance.now() / 1000;
        const elapsed = now - startTimeRef.current;
        const currentCyclePosition = elapsed % durationRef.current;
        startTimeRef.current = now - currentCyclePosition;
      }

      if (
        loop &&
        !wasLooping &&
        startTimeRef.current &&
        durationRef.current &&
        animFrameRef.current === null &&
        !document.hidden
      ) {
        animFrameRef.current = requestAnimationFrame(updateProgress);
      }
    },
    [updateProgress]
  );

  const retain = useCallback((audioKey: string) => {
    audioEngine.retain(audioKey);
  }, []);

  const release = useCallback((audioKey: string) => {
    return audioEngine.release(audioKey);
  }, []);

  const releaseUnreferenced = useCallback((audioKey: string) => {
    return audioEngine.releaseUnreferenced(audioKey);
  }, []);

  return {
    isPlaying,
    loadingTrackIds,
    fadeOutDuration,
    fadeOutStartedAt,
    duration,
    fadingOutTrackId,

    play,
    stop,
    preload,
    retain,
    release,
    releaseUnreferenced,
    setFadeOutDuration,
    setVolume,
    setLoop
  };
};
