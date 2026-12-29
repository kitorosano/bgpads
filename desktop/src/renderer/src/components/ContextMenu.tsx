import {
  DEFAULT_TIME_SIGNATURE,
  MAX_TRACK_VOLUME,
  MIN_TRACK_VOLUME,
  parseTimeSignature,
  TRACK_VOLUME_STEP_INCREMENT
} from '@bgpads/shared';
import { useAppConfig } from '@renderer/hooks/useAppConfig';
import { useI18n } from '@renderer/hooks/useI18n';
import type { CSSProperties } from 'react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  DEFAULT_COLORS,
  DEFAULT_METRONOME_TIME_SIGNATURES,
  SHORTCUT_KEYS_TO_IGNORE
} from '../../../constants';
import { AudioTrack } from '../types';
import { calculateMenuPosition, truncateFilename } from '../utils/uiUtils';
import { BpmInput } from './BpmInput';
import { CustomTimeSignatureInput } from './CustomTimeSignatureInput';

interface Props {
  track: AudioTrack;
  index: number;
  position: { x: number; y: number };
  isPlaying: boolean;
  isFadingOut: boolean;
  isMissing?: boolean;
  missingReason?: 'file' | 'tonal' | null;
  onOpenPadSettings?: () => void;
  onClose: () => void;
  onUpdate: (updatedTrack: AudioTrack) => void;
  onRemove: () => void;
  onStop: () => void;
  onChangeFile: () => void;
  onShortcutRecordingChange: (isRecording: boolean) => void;
  onShortcutChange: (keybinding: string | null) => void;
}

export const ContextMenu = ({
  track,
  index,
  position,
  isPlaying,
  isFadingOut,
  isMissing = false,
  missingReason = null,
  onOpenPadSettings,
  onClose,
  onUpdate,
  onRemove,
  onStop,
  onChangeFile,
  onShortcutRecordingChange,
  onShortcutChange
}: Props) => {
  const { t } = useI18n();
  const {
    timeSignature: activeTimeSignature,
    metronomeGrouping,
    setMetronomeGrouping
  } = useAppConfig();
  const menuRef = useRef<HTMLDivElement>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [adjustedPosition, setAdjustedPosition] = useState(position);

  const normalizedTrackTimeSignature = parseTimeSignature(
    track.timeSignature || DEFAULT_TIME_SIGNATURE
  ).timeSignature;
  const normalizedActiveTimeSignature = parseTimeSignature(activeTimeSignature).timeSignature;
  const canEditLiveGrouping =
    isPlaying || normalizedTrackTimeSignature === normalizedActiveTimeSignature;

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        onClose();
      }
    };

    document.addEventListener('mousedown', handleClickOutside);

    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [onClose]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isRecording) {
        e.preventDefault();
        e.stopPropagation();

        if (e.key === 'Escape') {
          setIsRecording(false);
          onShortcutRecordingChange(false);
          return;
        }

        const key = e.key.toUpperCase();
        if (SHORTCUT_KEYS_TO_IGNORE.includes(key)) return;

        onShortcutChange(key);
        setIsRecording(false);
        onShortcutRecordingChange(false);
        return;
      }

      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);

    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isRecording, onClose, onShortcutChange, onShortcutRecordingChange]);

  useEffect(() => {
    return () => {
      onShortcutRecordingChange(false);
    };
  }, [onShortcutRecordingChange]);

  const customFilePath = track.source.type === 'file' ? track.source.path : null;
  const effectiveMissing = isMissing || Boolean(missingReason);
  const isTonalUnavailable = missingReason === 'tonal' && track.source.type === 'tonal';
  const isTrackActive = isPlaying || isFadingOut;
  const isLoopEnabled = Boolean(track.loop);

  // Boundary detection
  useLayoutEffect(() => {
    if (!menuRef.current) return;

    const menu = menuRef.current;
    const menuRect = menu.getBoundingClientRect();
    const windowDimensions = { width: window.innerWidth, height: window.innerHeight };
    const menuDimensions = { width: menuRect.width, height: menuRect.height };

    const newPos = calculateMenuPosition(position, menuDimensions, windowDimensions);

    setAdjustedPosition(newPos);
  }, [position, normalizedTrackTimeSignature, isTonalUnavailable]);

  const handleRecordShortcutClick = () => {
    setIsRecording(true);
    onShortcutRecordingChange(true);
  };

  const padNumber = (index + 1).toString().padStart(2, '0');
  const title = `${t('editPad')} ${padNumber}`;
  const stoppingPadText = `${t('stoppingPad')} ${padNumber}`;
  const stopPadText = `${t('stopPad')} ${padNumber}`;
  const deletePadText = `${t('deletePad')} ${padNumber}`;

  return (
    <div
      ref={menuRef}
      className="context-menu"
      style={{ top: adjustedPosition.y, left: adjustedPosition.x }}
    >
      <div className="context-menu-header">
        <div className="context-menu-title-group">
          <span
            className="context-menu-color-dot"
            style={{ backgroundColor: track.color }}
            aria-hidden="true"
          />
          <span className="context-menu-title">{title}</span>
        </div>
        <button
          type="button"
          className="context-menu-close"
          onClick={onClose}
          aria-label={t('close')}
        >
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <line x1="18" y1="6" x2="6" y2="18" />
            <line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </button>
      </div>

      {isTonalUnavailable && track.source.type === 'tonal' && (
        <div className="context-menu-warning" role="alert">
          <div className="context-menu-warning-content">
            <svg
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="context-menu-warning-icon"
              aria-hidden="true"
            >
              <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
              <line x1="12" y1="9" x2="12" y2="13" />
              <line x1="12" y1="17" x2="12.01" y2="17" />
            </svg>
            <p className="context-menu-warning-text">
              {t('missingTonalDescription').replace('{key}', track.source.key)}
            </p>
          </div>
          {onOpenPadSettings && (
            <button
              type="button"
              className="context-menu-warning-btn"
              onClick={() => {
                onClose();
                onOpenPadSettings();
              }}
            >
              {t('configureTonalBank')}
            </button>
          )}
        </div>
      )}

      <div className="context-menu-section">
        <div className="menu-group">
          <label className="menu-label">{t('padName')}</label>
          <input
            type="text"
            value={track.name}
            onChange={(e) => onUpdate({ ...track, name: e.target.value })}
            className="context-menu-input"
          />
        </div>

        <div className="menu-group">
          <div className="flex-between">
            <label className="menu-label">{t('gain')}</label>
            <span className="gain-value">{(track.volume * 100).toFixed(0)}%</span>
          </div>
          <input
            type="range"
            className="gain-slider"
            min={MIN_TRACK_VOLUME}
            max={MAX_TRACK_VOLUME}
            step={TRACK_VOLUME_STEP_INCREMENT}
            value={track.volume}
            onChange={(e) => onUpdate({ ...track, volume: parseFloat(e.target.value) })}
            style={{ '--slider-thumb-color': 'var(--secondary)' } as CSSProperties}
          />
        </div>

        <div className="menu-group">
          <label className="menu-label">{t('activeColor')}</label>
          <div className="color-presets">
            {DEFAULT_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                className={`color-circle ${track.color === c ? 'active' : ''}`}
                style={{ backgroundColor: c }}
                onClick={() => onUpdate({ ...track, color: c })}
                aria-label={c}
                aria-pressed={track.color === c}
              />
            ))}
            <div className="color-circle custom-color-picker">
              <input
                type="color"
                value={track.color}
                aria-label={t('activeColor')}
                onChange={(e) => onUpdate({ ...track, color: e.target.value })}
              />
            </div>
          </div>
        </div>
      </div>

      <div className="context-menu-section">
        <div className="menu-row">
          <div className="menu-group flex-1">
            <label className="menu-label">{t('key')}</label>
            <button
              type="button"
              className={`key-record-btn ${isRecording ? 'recording' : ''}`}
              onClick={handleRecordShortcutClick}
            >
              {isRecording ? '...' : track.keybinding || t('none')}
            </button>
          </div>
          <div className="menu-group flex-2">
            <label className="menu-label">{t('source')}</label>
            <button
              type="button"
              className={`browse-btn ${effectiveMissing ? 'browse-btn--missing' : ''}`}
              onClick={onChangeFile}
              title={customFilePath ?? ''}
              disabled={isTrackActive}
            >
              {isTonalUnavailable
                ? t('changeSourceFile')
                : effectiveMissing
                  ? t('relocateFile')
                  : customFilePath
                    ? truncateFilename(customFilePath)
                    : t('browse')}
            </button>
          </div>
        </div>

        <div className="menu-toggle-row">
          <div className="menu-toggle-label-group">
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className={`menu-toggle-icon ${isLoopEnabled ? 'active' : ''}`}
              aria-hidden="true"
            >
              <polyline points="17 1 21 5 17 9" />
              <path d="M3 11V9a4 4 0 0 1 4-4h14" />
              <polyline points="7 23 3 19 7 15" />
              <path d="M21 13v2a4 4 0 0 1-4 4H3" />
            </svg>
            <span className="menu-label">{t('loop')}</span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={isLoopEnabled}
            aria-label={t('loop')}
            className={`hw-switch ${isLoopEnabled ? 'active' : ''}`}
            onClick={() => onUpdate({ ...track, loop: !isLoopEnabled })}
          >
            <span className="hw-switch-thumb" />
          </button>
        </div>
      </div>

      <div className="context-menu-section">
        <div className="menu-group">
          <label className="menu-label">{t('bpm')}</label>
          <BpmInput value={track.bpm} onChange={(newBpm) => onUpdate({ ...track, bpm: newBpm })} />
        </div>

        <div className="menu-group">
          <label className="menu-label">{t('timeSignature')}</label>
          <div className="time-sig-presets">
            {DEFAULT_METRONOME_TIME_SIGNATURES.map((ts) => (
              <button
                key={ts}
                type="button"
                className={`time-sig-btn ${normalizedTrackTimeSignature === ts ? 'active' : ''}`}
                onClick={() => onUpdate({ ...track, timeSignature: ts })}
              >
                {ts}
              </button>
            ))}
          </div>
          <CustomTimeSignatureInput
            value={normalizedTrackTimeSignature}
            onChange={(newTs) => onUpdate({ ...track, timeSignature: newTs })}
            grouping={canEditLiveGrouping ? metronomeGrouping : undefined}
            onGroupingChange={canEditLiveGrouping ? setMetronomeGrouping : undefined}
          />
        </div>
      </div>

      <button
        type="button"
        className={isTrackActive ? 'stop-pad-btn' : 'delete-pad-btn'}
        onClick={isPlaying ? onStop : onRemove}
        disabled={isFadingOut}
      >
        {isFadingOut ? stoppingPadText : isPlaying ? stopPadText : deletePadText}
      </button>
    </div>
  );
};
