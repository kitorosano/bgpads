import { playbackProgressStore } from '@renderer/audio/playbackProgressStore';
import { useI18n } from '@renderer/hooks/useI18n';
import { memo, useEffect, useRef } from 'react';
import { AudioTrack } from '../types';
import { Spinner } from './Spinner';

interface AudioButtonProps {
  track: AudioTrack;
  isPlaying: boolean;
  isLoading?: boolean;
  isFadingOut?: boolean;
  isMissing?: boolean;
  missingReason?: 'file' | 'tonal' | null;
  fadeOutDuration?: number; // seconds
  onPlay: (trackId: string) => void;
  onOpenContextMenu: (trackId: string, index: number, e: React.MouseEvent) => void;
  index: number;
  draggable?: boolean;
  isDragging?: boolean;
  isDragOver?: boolean;
  onDragStart?: (trackId: string, e: React.DragEvent<HTMLDivElement>) => void;
  onDragEnd?: () => void;
  onDragEnter?: (trackId: string, e: React.DragEvent<HTMLDivElement>) => void;
  onDragOver?: (trackId: string, e: React.DragEvent<HTMLDivElement>) => void;
  onDragLeave?: (trackId: string) => void;
  onDrop?: (trackId: string, e: React.DragEvent<HTMLDivElement>) => void;
}

const formatTime = (seconds: number): string => {
  const safeSeconds = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const mins = Math.floor(safeSeconds / 60);
  const secs = Math.floor(safeSeconds % 60);
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
};

const AudioButtonComponent = ({
  track,
  isPlaying,
  isLoading,
  isFadingOut = false,
  isMissing = false,
  missingReason = null,
  fadeOutDuration = 2,
  onPlay,
  onOpenContextMenu,
  index,
  draggable = false,
  isDragging = false,
  isDragOver = false,
  onDragStart,
  onDragEnd,
  onDragEnter,
  onDragOver,
  onDragLeave,
  onDrop
}: AudioButtonProps) => {
  const { t } = useI18n();

  const progressFillRef = useRef<HTMLDivElement | null>(null);
  const progressTextRef = useRef<HTMLSpanElement | null>(null);
  const lastTimeTextRef = useRef<string>('');

  useEffect(() => {
    const fillEl = progressFillRef.current;

    if (!isPlaying) {
      if (fillEl) {
        fillEl.style.transform = 'scaleX(0)';
      }
      lastTimeTextRef.current = '';
      return;
    }

    const applySnapshot = (snapshot: ReturnType<typeof playbackProgressStore.getSnapshot>) => {
      if (snapshot.playingTrackId !== track.id) return;

      if (progressFillRef.current) {
        const clamped = Math.max(0, Math.min(1, snapshot.progress));
        progressFillRef.current.style.transform = `scaleX(${clamped})`;
      }

      if (progressTextRef.current) {
        const nextText = `${formatTime(snapshot.currentTime)} / ${formatTime(snapshot.duration)}`;
        if (nextText !== lastTimeTextRef.current) {
          lastTimeTextRef.current = nextText;
          progressTextRef.current.textContent = nextText;
        }
      }
    };

    applySnapshot(playbackProgressStore.getSnapshot());
    return playbackProgressStore.subscribe(applySnapshot);
  }, [isPlaying, track.id]);

  const handleClick = () => {
    if (!isLoading && !isDragging) {
      onPlay(track.id);
    }
  };

  const handleContextMenu = (e: React.MouseEvent) => {
    if (!isLoading && !isDragging) {
      onOpenContextMenu(track.id, index, e);
    }
  };

  const effectiveMissing = isMissing || Boolean(missingReason);
  const missingBadgeText =
    missingReason === 'tonal' && track.source.type === 'tonal'
      ? t('missingTonalBadge').replace('{key}', track.source.key)
      : t('missingFileBadge');
  const missingShortText =
    missingReason === 'tonal' ? t('unavailableTonalShort') : t('missingFileShort');

  return (
    <div
      data-track-id={track.id}
      className={`audio-button-container ${isPlaying ? 'playing' : ''} ${isFadingOut ? 'fading' : ''} ${effectiveMissing ? 'missing' : ''} ${isDragging ? 'dragging' : ''} ${isDragOver ? 'drag-over' : ''}`}
      style={
        {
          '--button-color': track.color,
          '--fade-out-duration': `${fadeOutDuration}s`,
          cursor: isLoading ? 'default' : 'pointer'
        } as React.CSSProperties
      }
      onClick={handleClick}
      onContextMenu={handleContextMenu}
      draggable={draggable && !isLoading}
      onDragStart={onDragStart ? (e) => onDragStart(track.id, e) : undefined}
      onDragEnd={onDragEnd}
      onDragEnter={onDragEnter ? (e) => onDragEnter(track.id, e) : undefined}
      onDragOver={onDragOver ? (e) => onDragOver(track.id, e) : undefined}
      onDragLeave={onDragLeave ? () => onDragLeave(track.id) : undefined}
      onDrop={onDrop ? (e) => onDrop(track.id, e) : undefined}
    >
      {isLoading && <Spinner />}
      <div className={`audio-button-content ${isLoading ? 'is-loading' : ''}`}>
        <div className="pad-header">
          <span className="pad-index">
            {t('pad')} {(index + 1).toString().padStart(2, '0')}
          </span>
          <div className="pad-header-badges">
            {effectiveMissing && (
              <span
                className="missing-badge"
                title={missingBadgeText}
                aria-label={missingBadgeText}
              >
                <svg
                  width="12"
                  height="12"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
                  <line x1="12" y1="9" x2="12" y2="13" />
                  <line x1="12" y1="17" x2="12.01" y2="17" />
                </svg>
              </span>
            )}
            {track.loop && (
              <span className="loop-badge" title={t('loopEnabled')} aria-label={t('loopEnabled')}>
                <svg
                  width="12"
                  height="12"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <polyline points="17 1 21 5 17 9" />
                  <path d="M3 11V9a4 4 0 0 1 4-4h14" />
                  <polyline points="7 23 3 19 7 15" />
                  <path d="M21 13v2a4 4 0 0 1-4 4H3" />
                </svg>
              </span>
            )}
            {track.keybinding && <span className="keybinding-text">{track.keybinding}</span>}
          </div>
        </div>
        <span className="track-name" title={track.name}>
          {track.name}
        </span>
        <div className="pad-footer">
          <div className="progress-container">
            {isPlaying ? (
              <span ref={progressTextRef} className="progress-text">
                00:00 / 00:00
              </span>
            ) : isFadingOut ? (
              <span className="fading-text">{t('fading')}</span>
            ) : effectiveMissing ? (
              <span className="missing-text">{missingShortText}</span>
            ) : (
              <span className="ready-text">{t('ready')}</span>
            )}
            <div className="progress-bar-bg">
              <div ref={progressFillRef} className="progress-bar-fill" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export const AudioButton = memo(AudioButtonComponent);
