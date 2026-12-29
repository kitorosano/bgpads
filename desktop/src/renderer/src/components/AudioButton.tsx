import { AudioTrack } from '../types';
import { useI18n } from '@renderer/hooks/useI18n';
import { Spinner } from './Spinner';

interface AudioButtonProps {
  track: AudioTrack;
  isPlaying: boolean;
  isLoading?: boolean;
  isFadingOut?: boolean;
  fadeOutDuration?: number; // seconds
  onClick: () => void;
  onContextMenu: (e: React.MouseEvent) => void;
  index: number;
  playbackProgress?: number; // 0 to 1
  currentTime?: number; // seconds
  duration?: number; // seconds
  draggable?: boolean;
  isDragging?: boolean;
  isDragOver?: boolean;
  onDragStart?: (e: React.DragEvent<HTMLDivElement>) => void;
  onDragEnd?: (e: React.DragEvent<HTMLDivElement>) => void;
  onDragEnter?: (e: React.DragEvent<HTMLDivElement>) => void;
  onDragOver?: (e: React.DragEvent<HTMLDivElement>) => void;
  onDragLeave?: (e: React.DragEvent<HTMLDivElement>) => void;
  onDrop?: (e: React.DragEvent<HTMLDivElement>) => void;
}

const formatTime = (seconds: number): string => {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
};

export const AudioButton = ({
  track,
  isPlaying,
  isLoading,
  isFadingOut = false,
  fadeOutDuration = 2,
  onClick,
  onContextMenu,
  index,
  playbackProgress = 0,
  currentTime = 0,
  duration = 0,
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

  const handleClick = () => {
    if (!isLoading && !isDragging) {
      onClick();
    }
  };

  const handleContextMenu = (e: React.MouseEvent) => {
    if (!isLoading && !isDragging) {
      onContextMenu(e);
    }
  };

  return (
    <div
      className={`audio-button-container ${isPlaying ? 'playing' : ''} ${isFadingOut ? 'fading' : ''} ${isDragging ? 'dragging' : ''} ${isDragOver ? 'drag-over' : ''}`}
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
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onDragEnter={onDragEnter}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      {isLoading && <Spinner />}
      <div className={`audio-button-content ${isLoading ? 'is-loading' : ''}`}>
        <div className="pad-header">
          <span className="pad-index">
            {t('pad')} {(index + 1).toString().padStart(2, '0')}
          </span>
          <div className="pad-header-badges">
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
              <span className="progress-text">
                {formatTime(currentTime)} / {formatTime(duration)}
              </span>
            ) : isFadingOut ? (
              <span className="fading-text">{t('fading')}</span>
            ) : (
              <span className="ready-text">{t('ready')}</span>
            )}
            <div className="progress-bar-bg">
              <div className="progress-bar-fill" style={{ width: `${playbackProgress * 100}%` }} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
