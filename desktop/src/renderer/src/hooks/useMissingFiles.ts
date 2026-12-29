import { normalizeTrack } from '@bgpads/shared';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AudioTrack } from '../types';
import { syncPositionBasedKeybindings } from '../utils/trackUtils';

export type MissingFilesModalMode = 'startup' | 'import';

export type MissingFileResolution =
  { action: 'keep' } | { action: 'replace'; newPath: string } | { action: 'remove' };

export interface MissingFileItem {
  trackId: string;
  name: string;
  originalPath: string;
  isActive: boolean;
  resolution: MissingFileResolution;
}

export interface MissingFilesSearchSummary {
  found: number;
  total: number;
  directory: string;
}

export interface MissingFilesModalState {
  mode: MissingFilesModalMode;
  items: MissingFileItem[];
  stagedTracks: AudioTrack[] | null;
  hasTonalWithoutBank: boolean;
  lastSearchSummary: MissingFilesSearchSummary | null;
  focusedTrackId: string | null;
}

interface UseMissingFilesParams {
  tracks: AudioTrack[];
  setTracks: React.Dispatch<React.SetStateAction<AudioTrack[]>>;
  isLoading: boolean;
  bpm: number;
  timeSignature: string;
  tonalPadBankPath?: string;
  autoAssignPositionBasedShortcuts?: boolean;
  playingTrackId: string | null;
  fadingOutTrackId: string | null;
}

const getMissingKey = (trackId: string, filePath: string): string => `${trackId}:${filePath}`;

const getFileTracks = (trackList: AudioTrack[]): Array<{ track: AudioTrack; path: string }> => {
  const result: Array<{ track: AudioTrack; path: string }> = [];

  for (const track of trackList) {
    if (track.source.type === 'file') {
      result.push({ track, path: track.source.path });
    }
  }

  return result;
};

export const useMissingFiles = ({
  tracks,
  setTracks,
  isLoading,
  bpm,
  timeSignature,
  tonalPadBankPath,
  autoAssignPositionBasedShortcuts,
  playingTrackId,
  fadingOutTrackId
}: UseMissingFilesParams) => {
  const [missingTrackIds, setMissingTrackIds] = useState<Set<string>>(() => new Set());
  const [modalState, setModalState] = useState<MissingFilesModalState | null>(null);
  const [isSearching, setIsSearching] = useState(false);

  const tracksRef = useRef(tracks);
  tracksRef.current = tracks;

  const activeIdsRef = useRef({ playingTrackId, fadingOutTrackId });
  activeIdsRef.current = { playingTrackId, fadingOutTrackId };

  const missingTrackIdsRef = useRef(missingTrackIds);
  missingTrackIdsRef.current = missingTrackIds;

  const modalModeRef = useRef<MissingFilesModalMode | null>(null);
  modalModeRef.current = modalState?.mode ?? null;

  const dismissedKeysRef = useRef<Set<string>>(new Set());

  const applyShortcutPolicy = useCallback(
    (nextTracks: AudioTrack[]) =>
      autoAssignPositionBasedShortcuts ? syncPositionBasedKeybindings(nextTracks) : nextTracks,
    [autoAssignPositionBasedShortcuts]
  );

  const isTrackActive = useCallback(
    (trackId: string) => trackId === playingTrackId || trackId === fadingOutTrackId,
    [playingTrackId, fadingOutTrackId]
  );

  const buildItemsFromTracks = useCallback(
    (
      trackList: AudioTrack[],
      targetMissingIds: Set<string>,
      forceInactive = false
    ): MissingFileItem[] => {
      const items: MissingFileItem[] = [];

      for (const track of trackList) {
        if (track.source.type !== 'file') continue;
        if (!targetMissingIds.has(track.id)) continue;

        items.push({
          trackId: track.id,
          name: track.name,
          originalPath: track.source.path,
          isActive: forceInactive ? false : isTrackActive(track.id),
          resolution: { action: 'keep' }
        });
      }

      return items;
    },
    [isTrackActive]
  );

  const filePathsKey = useMemo(() => {
    const uniquePaths = Array.from(new Set(getFileTracks(tracks).map((entry) => entry.path)));
    uniquePaths.sort();
    return uniquePaths.join('\n');
  }, [tracks]);

  // Keep isActive flags fresh if playback state changes while the startup modal is open.
  useEffect(() => {
    setModalState((prev) => {
      if (!prev || prev.mode !== 'startup') return prev;

      let changed = false;
      const nextItems = prev.items.map((item) => {
        const active = item.trackId === playingTrackId || item.trackId === fadingOutTrackId;
        if (active === item.isActive) return item;
        changed = true;
        return {
          ...item,
          isActive: active,
          resolution:
            active && item.resolution.action === 'remove'
              ? { action: 'keep' as const }
              : item.resolution
        };
      });

      return changed ? { ...prev, items: nextItems } : prev;
    });
  }, [playingTrackId, fadingOutTrackId]);

  // Check existence of active setlist file tracks on startup and whenever file paths change.
  useEffect(() => {
    if (isLoading) return;

    const paths = filePathsKey ? filePathsKey.split('\n') : [];

    if (paths.length === 0) {
      setMissingTrackIds((prev) => (prev.size === 0 ? prev : new Set()));
      return;
    }

    let cancelled = false;

    window.api
      .checkFilesExist(paths)
      .then((existsMap) => {
        if (cancelled) return;

        const currentTracks = tracksRef.current;
        const nextMissingIds = new Set<string>();
        const missingItems: MissingFileItem[] = [];
        let hasUndismissedMissing = false;

        for (const { track, path: filePath } of getFileTracks(currentTracks)) {
          if (existsMap[filePath] === false) {
            nextMissingIds.add(track.id);
            const key = getMissingKey(track.id, filePath);
            if (!dismissedKeysRef.current.has(key)) {
              hasUndismissedMissing = true;
            }
            missingItems.push({
              trackId: track.id,
              name: track.name,
              originalPath: filePath,
              isActive:
                track.id === activeIdsRef.current.playingTrackId ||
                track.id === activeIdsRef.current.fadingOutTrackId,
              resolution: { action: 'keep' }
            });
          }
        }

        setMissingTrackIds(nextMissingIds);

        if (missingItems.length > 0 && hasUndismissedMissing && modalModeRef.current === null) {
          setModalState({
            mode: 'startup',
            items: missingItems,
            stagedTracks: null,
            hasTonalWithoutBank: false,
            lastSearchSummary: null,
            focusedTrackId: null
          });
        }
      })
      .catch((error) => {
        console.error('[useMissingFiles] Failed to check file existence:', error);
      });

    return () => {
      cancelled = true;
    };
  }, [isLoading, filePathsKey]);

  const checkImportedTracks = useCallback(
    async (rawImported: unknown[]) => {
      const normalized: AudioTrack[] = [];

      for (const item of rawImported) {
        const track = normalizeTrack(item, { bpm, timeSignature });
        if (track) {
          normalized.push(track as AudioTrack);
        }
      }

      if (normalized.length === 0) return;

      const fileTracks = getFileTracks(normalized);
      const uniquePaths = Array.from(new Set(fileTracks.map((entry) => entry.path)));

      let existsMap: Record<string, boolean> = {};
      if (uniquePaths.length > 0) {
        try {
          existsMap = await window.api.checkFilesExist(uniquePaths);
        } catch (error) {
          console.error('[useMissingFiles] Failed to check imported track files:', error);
          existsMap = {};
        }
      }

      const missingItems: MissingFileItem[] = [];
      for (const { track, path: filePath } of fileTracks) {
        if (existsMap[filePath] === false) {
          missingItems.push({
            trackId: track.id,
            name: track.name,
            originalPath: filePath,
            isActive: false,
            resolution: { action: 'keep' }
          });
        }
      }

      const hasTonalWithoutBank =
        !tonalPadBankPath && normalized.some((track) => track.source.type === 'tonal');

      if (missingItems.length === 0 && !hasTonalWithoutBank) {
        setTracks(applyShortcutPolicy(normalized));
        setMissingTrackIds(new Set());
        setModalState(null);
        return;
      }

      setModalState({
        mode: 'import',
        items: missingItems,
        stagedTracks: normalized,
        hasTonalWithoutBank,
        lastSearchSummary: null,
        focusedTrackId: null
      });
    },
    [bpm, timeSignature, tonalPadBankPath, setTracks, applyShortcutPolicy]
  );

  const replaceItem = useCallback(
    async (trackId: string) => {
      const currentItem = modalState?.items.find((item) => item.trackId === trackId);
      if (!currentItem) return;

      const defaultPath =
        currentItem.resolution.action === 'replace'
          ? currentItem.resolution.newPath
          : currentItem.originalPath;

      try {
        const newPath = await window.api.selectReplacementAudioFile(defaultPath);
        if (!newPath) return;

        setModalState((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            items: prev.items.map((item) =>
              item.trackId === trackId
                ? { ...item, resolution: { action: 'replace', newPath } }
                : item
            )
          };
        });
      } catch (error) {
        console.error('[useMissingFiles] Failed to select replacement file:', error);
      }
    },
    [modalState]
  );

  const toggleRemoveItem = useCallback((trackId: string) => {
    setModalState((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        items: prev.items.map((item) => {
          if (item.trackId !== trackId || item.isActive) return item;
          return {
            ...item,
            resolution:
              item.resolution.action === 'remove' ? { action: 'keep' } : { action: 'remove' }
          };
        })
      };
    });
  }, []);

  const searchInFolder = useCallback(async () => {
    if (!modalState) return;

    const entries = modalState.items
      .filter((item) => item.resolution.action === 'keep')
      .map((item) => ({
        trackId: item.trackId,
        originalPath: item.originalPath
      }));

    if (entries.length === 0) return;

    setIsSearching(true);

    try {
      const result = await window.api.searchMissingFilesInDirectory(entries);
      if (!result) return;

      const matchedCount = Object.keys(result.matches).length;

      setModalState((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          items: prev.items.map((item) => {
            const matchedPath = result.matches[item.trackId];
            if (!matchedPath || item.resolution.action !== 'keep') return item;
            return {
              ...item,
              resolution: { action: 'replace', newPath: matchedPath }
            };
          }),
          lastSearchSummary: {
            found: matchedCount,
            total: entries.length,
            directory: result.directory
          }
        };
      });
    } catch (error) {
      console.error('[useMissingFiles] Failed to search folder for missing files:', error);
    } finally {
      setIsSearching(false);
    }
  }, [modalState]);

  const confirmModal = useCallback(() => {
    if (!modalState) return;

    const resolutionMap = new Map(modalState.items.map((item) => [item.trackId, item.resolution]));

    const baseTracks =
      modalState.mode === 'import' ? (modalState.stagedTracks ?? []) : tracksRef.current;

    const finalTracks: AudioTrack[] = [];
    const remainingMissingIds = new Set<string>();

    for (const track of baseTracks) {
      const resolution = resolutionMap.get(track.id);

      if (!resolution) {
        finalTracks.push(track);
        continue;
      }

      if (resolution.action === 'remove') {
        const canRemove = modalState.mode === 'import' || !isTrackActive(track.id);
        if (canRemove) continue;

        finalTracks.push(track);
        if (track.source.type === 'file') {
          remainingMissingIds.add(track.id);
          dismissedKeysRef.current.add(getMissingKey(track.id, track.source.path));
        }
        continue;
      }

      if (resolution.action === 'replace') {
        finalTracks.push({
          ...track,
          source: {
            type: 'file',
            path: resolution.newPath
          }
        });
        continue;
      }

      // action === 'keep'
      finalTracks.push(track);
      if (track.source.type === 'file') {
        remainingMissingIds.add(track.id);
        dismissedKeysRef.current.add(getMissingKey(track.id, track.source.path));
      }
    }

    setTracks(applyShortcutPolicy(finalTracks));
    setMissingTrackIds(remainingMissingIds);
    setModalState(null);
  }, [modalState, isTrackActive, setTracks, applyShortcutPolicy]);

  const dismissModal = useCallback(() => {
    if (!modalState) return;

    if (modalState.mode === 'startup') {
      for (const item of modalState.items) {
        dismissedKeysRef.current.add(getMissingKey(item.trackId, item.originalPath));
      }
    }

    setModalState(null);
  }, [modalState]);

  const openModalForTrack = useCallback(
    (trackId: string) => {
      const currentMissingIds = missingTrackIdsRef.current;
      const items = buildItemsFromTracks(tracksRef.current, currentMissingIds, false);

      if (items.length === 0) return;

      setModalState({
        mode: 'startup',
        items,
        stagedTracks: null,
        hasTonalWithoutBank: false,
        lastSearchSummary: null,
        focusedTrackId: currentMissingIds.has(trackId) ? trackId : null
      });
    },
    [buildItemsFromTracks]
  );

  const markTrackRelocated = useCallback((trackId: string, newPath: string) => {
    void newPath;
    setMissingTrackIds((prev) => {
      if (!prev.has(trackId)) return prev;
      const next = new Set(prev);
      next.delete(trackId);
      return next;
    });

    for (const key of Array.from(dismissedKeysRef.current)) {
      if (key.startsWith(`${trackId}:`)) {
        dismissedKeysRef.current.delete(key);
      }
    }

    setModalState((prev) => {
      if (!prev || prev.mode !== 'startup') return prev;
      const remaining = prev.items.filter((item) => item.trackId !== trackId);
      if (remaining.length === 0) return null;
      return { ...prev, items: remaining };
    });
  }, []);

  return {
    missingTrackIds,
    modalState,
    isSearching,
    checkImportedTracks,
    replaceItem,
    toggleRemoveItem,
    searchInFolder,
    confirmModal,
    dismissModal,
    openModalForTrack,
    markTrackRelocated
  };
};
