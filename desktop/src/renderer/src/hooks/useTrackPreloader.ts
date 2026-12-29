import { useEffect, useRef } from 'react';
import { AudioTrack } from '../types';

const getTrackSourceKey = (track: AudioTrack, tonalPadBankPath?: string): string => {
  switch (track.source.type) {
    case 'file':
      return `file:${track.source.path}`;

    case 'tonal':
      return `tonal:${tonalPadBankPath ?? ''}:${track.source.key}`;
  }
};

interface Props {
  tracks: AudioTrack[];
  preload: (track: AudioTrack) => Promise<string>;
  retain: (audioKey: string) => void;
  release: (audioKey: string) => boolean;
  releaseUnreferenced: (audioKey: string) => boolean;
  tonalPadBankPath?: string;
  missingTrackIds?: Set<string>;
}

interface RetainedTrack {
  sourceKey: string;
  audioKey: string;
}

export const useTrackPreloader = ({
  tracks,
  preload,
  retain,
  release,
  releaseUnreferenced,
  tonalPadBankPath,
  missingTrackIds
}: Props) => {
  const currentStateRef = useRef({
    tracks,
    tonalPadBankPath,
    missingTrackIds
  });
  const retainedTracksRef = useRef(new Map<string, RetainedTrack>());
  const loadingTracksRef = useRef(new Map<string, string>());
  const lifecycleRef = useRef({
    release,
    releaseUnreferenced
  });

  useEffect(() => {
    currentStateRef.current = {
      tracks,
      tonalPadBankPath,
      missingTrackIds
    };
  }, [tracks, tonalPadBankPath, missingTrackIds]);

  useEffect(() => {
    const currentTracks = new Map(
      tracks
        .filter((track) => !missingTrackIds?.has(track.id))
        .map((track) => [track.id, getTrackSourceKey(track, tonalPadBankPath)])
    );

    // Release tracks that were removed, became missing, or whose source changed.
    for (const [trackId, retained] of retainedTracksRef.current) {
      const currentSourceKey = currentTracks.get(trackId);

      if (currentSourceKey === retained.sourceKey) continue;

      release(retained.audioKey);
      retainedTracksRef.current.delete(trackId);
    }

    // Preload tracks that are new or whose source changed (skipping missing files).
    for (const track of tracks) {
      if (missingTrackIds?.has(track.id)) continue;

      const sourceKey = getTrackSourceKey(track, tonalPadBankPath);
      const retained = retainedTracksRef.current.get(track.id);

      if (retained?.sourceKey === sourceKey) continue;
      if (loadingTracksRef.current.get(track.id) === sourceKey) continue;

      loadingTracksRef.current.set(track.id, sourceKey);

      preload(track)
        .then((audioKey) => {
          if (loadingTracksRef.current.get(track.id) === sourceKey) {
            loadingTracksRef.current.delete(track.id);
          }

          const {
            tracks: currentTracks,
            tonalPadBankPath: currentTonalPadBankPath,
            missingTrackIds: currentMissingTrackIds
          } = currentStateRef.current;

          if (currentMissingTrackIds?.has(track.id)) {
            releaseUnreferenced(audioKey);
            return;
          }

          const currentTrack = currentTracks.find((candidate) => candidate.id === track.id);

          const currentSourceKey = currentTrack
            ? getTrackSourceKey(currentTrack, currentTonalPadBankPath)
            : null;
          // Track was deleted, changed source or switched tonal pad bank while loading.
          if (currentSourceKey !== sourceKey) {
            releaseUnreferenced(audioKey);
            return;
          }

          retain(audioKey);

          retainedTracksRef.current.set(track.id, {
            sourceKey,
            audioKey
          });
        })
        .catch((error) => {
          if (loadingTracksRef.current.get(track.id) === sourceKey) {
            loadingTracksRef.current.delete(track.id);
          }

          console.error(`Failed to preload track "${track.name}":`, error);
        });
    }
  }, [tracks, preload, retain, release, releaseUnreferenced, tonalPadBankPath, missingTrackIds]);

  useEffect(() => {
    lifecycleRef.current = {
      release,
      releaseUnreferenced
    };
  }, [release, releaseUnreferenced]);

  useEffect(() => {
    return () => {
      const { release: releaseCurrent } = lifecycleRef.current;

      for (const { audioKey } of retainedTracksRef.current.values()) {
        releaseCurrent(audioKey);
      }

      retainedTracksRef.current.clear();
      loadingTracksRef.current.clear();

      currentStateRef.current = {
        tracks: [],
        tonalPadBankPath: undefined,
        missingTrackIds: undefined
      };
    };
  }, []);
};
