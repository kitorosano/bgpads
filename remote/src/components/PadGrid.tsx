import type { RemoteTrack } from '@bgpads/shared';
import { useMemo, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { useI18n } from '../hooks/useI18n';
import { useInterpolatedPlayback } from '../hooks/useInterpolatedPlayback';
import type { SendRemoteCommand } from '../types';
import { getCommandErrorMessage } from '../utils/commandErrors';
import { triggerHapticFeedback } from '../utils/haptics';
import { FadeOutProgress } from './FadeOutProgress';
import './PadGrid.css';
import { DragHandleIcon } from './icons/DragHandle';

interface Props {
  isEditMode: boolean;
  disabled: boolean;
  tracks: RemoteTrack[];
  loadingTrackIds: string[];
  playingTrackId: string | null;
  currentTime: number;
  duration: number;
  fadingOutTrackId: string | null;
  fadeOutDuration: number;
  fadeOutStartedAt: number | null;
  sendCommand: SendRemoteCommand;
  onCommandError: (message: string) => void;
  onSelectTrack: (trackId: string) => void;
}

export function PadGrid({
  isEditMode,
  disabled,
  tracks,
  loadingTrackIds,
  playingTrackId,
  currentTime,
  duration,
  fadingOutTrackId,
  fadeOutDuration,
  fadeOutStartedAt,
  sendCommand,
  onCommandError,
  onSelectTrack
}: Props) {
  const { t } = useI18n();

  const loadingSet = useMemo(() => new Set(loadingTrackIds), [loadingTrackIds]);

  const { currentTime: displayTime, progress: displayProgress } = useInterpolatedPlayback({
    playingTrackId,
    currentTime,
    duration,
    disabled
  });

  const dragRef = useRef<{
    pointerId: number;
    sourceTrackId: string;
  } | null>(null);
  const [draggedTrackId, setDraggedTrackId] = useState<string | null>(null);
  const [targetTrackId, setTargetTrackId] = useState<string | null>(null);

  const [pendingPlayTrackId, setPendingPlayTrackId] = useState<string | null>(null);
  const pendingPlayTrackIdRef = useRef<string | null>(null);
  const playRequestSeqRef = useRef(0);

  const [isReordering, setIsReordering] = useState(false);
  const isReorderingRef = useRef(false);

  const handleOnClick = async (trackId: string) => {
    if (isEditMode) {
      if (isReorderingRef.current) return;
      onSelectTrack(trackId);
      return;
    }

    const isLoading = loadingSet.has(trackId);
    if (disabled || isLoading || pendingPlayTrackIdRef.current === trackId) return;

    triggerHapticFeedback();

    const requestSeq = playRequestSeqRef.current + 1;
    playRequestSeqRef.current = requestSeq;
    pendingPlayTrackIdRef.current = trackId;
    setPendingPlayTrackId(trackId);

    const result = await sendCommand({ type: 'track.play', trackId });

    if (playRequestSeqRef.current === requestSeq) {
      pendingPlayTrackIdRef.current = null;
      setPendingPlayTrackId(null);
    }

    if (!result.ok && result.code !== 'PLAYBACK_SUPERSEDED') {
      onCommandError(getCommandErrorMessage(result, t));
    }
  };

  const handleDragStart = (event: PointerEvent<HTMLSpanElement>, trackId: string) => {
    if (!isEditMode || disabled || isReorderingRef.current) return;

    event.preventDefault();
    event.stopPropagation();

    dragRef.current = {
      pointerId: event.pointerId,
      sourceTrackId: trackId
    };

    event.currentTarget.setPointerCapture(event.pointerId);

    setDraggedTrackId(trackId);
    setTargetTrackId(null);
  };

  const handleDragMove = (event: PointerEvent<HTMLSpanElement>) => {
    if (dragRef.current?.pointerId !== event.pointerId) return;

    const element = document.elementFromPoint(event.clientX, event.clientY);

    const pad = element?.closest<HTMLElement>('[data-track-id]');
    const nextTargetId = pad?.dataset.trackId ?? null;

    setTargetTrackId(nextTargetId === dragRef.current?.sourceTrackId ? null : nextTargetId);
  };

  const handleDragEnd = (event: PointerEvent<HTMLSpanElement>) => {
    const drag = dragRef.current;

    if (!drag || drag.pointerId !== event.pointerId) return;

    const element = document.elementFromPoint(event.clientX, event.clientY);

    const pad = element?.closest<HTMLElement>('[data-track-id]');
    const destinationId = pad?.dataset.trackId;

    dragRef.current = null;
    setDraggedTrackId(null);
    setTargetTrackId(null);

    if (destinationId && destinationId !== drag.sourceTrackId && !isReorderingRef.current) {
      isReorderingRef.current = true;
      setIsReordering(true);

      void sendCommand({
        type: 'track.reorder',
        sourceTrackId: drag.sourceTrackId,
        targetTrackId: destinationId
      }).then((result) => {
        isReorderingRef.current = false;
        setIsReordering(false);

        if (!result.ok) {
          onCommandError(getCommandErrorMessage(result, t));
        }
      });
    }
  };

  const handleDragCancel = () => {
    dragRef.current = null;
    setDraggedTrackId(null);
    setTargetTrackId(null);
  };

  const trackCount = tracks.length;
  const gridSize =
    trackCount <= 2 ? 'small' : trackCount <= 6 ? 'medium' : trackCount <= 12 ? 'large' : 'dense';
  const columns = trackCount <= 2 ? 1 : trackCount <= 6 ? 2 : trackCount <= 12 ? 3 : 4;
  const landscapeColumns = trackCount <= 2 ? 2 : trackCount <= 6 ? 3 : trackCount <= 12 ? 4 : 6;
  const rows = Math.ceil(trackCount / columns);
  const landscapeRows = Math.ceil(trackCount / landscapeColumns);

  const formatRemainingTime = (currentTime: number, duration: number): string => {
    const remaining = Math.max(0, Math.ceil(duration - currentTime));
    const minutes = Math.floor(remaining / 60);
    const seconds = remaining % 60;

    return `−${minutes}:${String(seconds).padStart(2, '0')}`;
  };

  return (
    <section
      className={`pad-grid pad-grid--${gridSize} ${
        !isEditMode ? 'pad-grid--with-fab' : ''
      } ${isReordering ? 'pad-grid--reordering' : ''}`}
      data-track-count={trackCount}
      aria-busy={isReordering}
      style={
        {
          '--grid-columns': columns,
          '--grid-landscape-columns': landscapeColumns,
          '--grid-rows': rows,
          '--grid-landscape-rows': landscapeRows
        } as CSSProperties
      }
    >
      {tracks.map((track) => {
        const isPlaying = track.id === playingTrackId;
        const isFading = track.id === fadingOutTrackId;
        const isLoading = !isEditMode && loadingSet.has(track.id);
        const isPending = !isEditMode && track.id === pendingPlayTrackId;

        return (
          <button
            key={track.id}
            type="button"
            className={`pad 
              ${isPlaying ? 'pad--playing' : isFading ? 'pad--fading' : ''} 
              ${isLoading ? 'pad--loading' : ''}
              ${isPending ? 'pad--pending' : ''}
              ${isEditMode ? 'pad--editing' : ''} 
              ${draggedTrackId === track.id ? 'pad--dragging' : ''}
              ${targetTrackId === track.id ? 'pad--drop-target' : ''}
          `}
            style={{ '--pad-color': track.color } as CSSProperties}
            disabled={disabled || isLoading || (isEditMode && isReordering)}
            aria-busy={isPending || isLoading}
            onClick={() => void handleOnClick(track.id)}
            data-track-id={track.id}
          >
            {isEditMode && (
              <span
                className={`pad__drag-handle ${isReordering ? 'pad__drag-handle--disabled' : ''}`}
                role="button"
                tabIndex={isReordering ? -1 : 0}
                aria-label={t('movePad').replace('{name}', track.name)}
                aria-disabled={isReordering}
                onClick={(event) => event.stopPropagation()}
                onPointerDown={(event) => handleDragStart(event, track.id)}
                onPointerMove={handleDragMove}
                onPointerUp={handleDragEnd}
                onPointerCancel={handleDragCancel}
              >
                <DragHandleIcon />
              </span>
            )}
            <strong className="pad__name">{track.name}</strong>

            {isLoading && !isPlaying && !isFading && (
              <>
                <span className="pad__loading-badge" role="status">
                  <span className="pad__loading-spinner" aria-hidden="true" />
                  <span>{t('preloading')}</span>
                </span>
                <span className="pad__loading-bar" aria-hidden="true">
                  <span className="pad__loading-bar-fill" />
                </span>
              </>
            )}

            {isFading && <span className="pad__state">{t('fading')}</span>}
            {isFading && fadeOutStartedAt !== null && (
              <FadeOutProgress
                key={fadeOutStartedAt}
                startedAt={fadeOutStartedAt}
                duration={fadeOutDuration}
              />
            )}

            {isPlaying && duration > 0 && (
              <span className="pad__remaining-time">
                {formatRemainingTime(displayTime, duration)}
              </span>
            )}
            {isPlaying && (
              <span className="pad-grid__progress" aria-hidden="true">
                <span
                  className="pad-grid__progress-fill"
                  style={{
                    width: `${displayProgress * 100}%`
                  }}
                />
              </span>
            )}
          </button>
        );
      })}
    </section>
  );
}
