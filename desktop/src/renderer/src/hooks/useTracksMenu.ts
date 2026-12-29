import { AudioTrack } from '@renderer/types';
import { useEffect } from 'react';

interface Props {
  tracks: AudioTrack[];
  onImportTracks: (rawTracks: unknown[]) => Promise<void>;
  onAddFiles: () => Promise<void>;
  onClearTracks: () => void;
}

export const useTracksMenu = ({ tracks, onImportTracks, onAddFiles, onClearTracks }: Props) => {
  useEffect(() => {
    const removeAddAudioListener = window.api.onMenuAddAudio(() => onAddFiles());

    const removeClearPadsListener = window.api.onMenuClearPads(() => {
      onClearTracks();
    });

    const removeExportListener = window.api.onMenuExportTracks(async () => {
      if (tracks.length === 0) return;

      const content = JSON.stringify(tracks, null, 2);
      await window.api.saveTracksFile(content);
    });

    const removeImportListener = window.api.onMenuImportTracks(async () => {
      try {
        const importedTracks = await window.api.loadTracksFile();

        if (importedTracks && Array.isArray(importedTracks) && importedTracks.length > 0) {
          await onImportTracks(importedTracks);
        }
      } catch (error) {
        console.error('Error importing tracks:', error);
      }
    });

    return () => {
      removeAddAudioListener();
      removeClearPadsListener();
      removeExportListener();
      removeImportListener();
    };
  }, [tracks, onImportTracks, onAddFiles, onClearTracks]);
};
