import { useI18n } from '@renderer/hooks/useI18n';
import type { CSSProperties, ReactNode } from 'react';

export type DesktopSubView = 'settings' | 'remote' | 'remote-guide' | 'about';

export interface LivePlaybackStatus {
  playingTrackName: string | null;
  playingTrackColor: string | null;
  metronomePlaying: boolean;
  bpm: number;
}

interface SubpageShellProps {
  activeView: DesktopSubView;
  onSelectView: (view: DesktopSubView) => void;
  onBack: () => void;
  playbackStatus: LivePlaybackStatus;
  children: ReactNode;
}

export const SubpageShell = ({
  activeView,
  onSelectView,
  onBack,
  playbackStatus,
  children
}: SubpageShellProps) => {
  const { t } = useI18n();

  const hasLiveActivity = Boolean(
    playbackStatus.playingTrackName || playbackStatus.metronomePlaying
  );

  return (
    <div className="subpage-shell">
      <header className="subpage-topbar">
        <div className="subpage-topbar-left">
          <button type="button" className="hw-btn hw-btn--ghost subpage-back-btn" onClick={onBack}>
            <svg
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <line x1="19" y1="12" x2="5" y2="12" />
              <polyline points="12 19 5 12 12 5" />
            </svg>
            <span>{t('backToPads')}</span>
          </button>
        </div>

        <nav className="subpage-nav-segmented" aria-label={t('preferences')}>
          <button
            type="button"
            className={`subpage-nav-tab ${activeView === 'settings' ? 'active' : ''}`}
            aria-current={activeView === 'settings' ? 'page' : undefined}
            onClick={() => onSelectView('settings')}
          >
            {t('preferences')}
          </button>
          <button
            type="button"
            className={`subpage-nav-tab ${activeView === 'remote' ? 'active' : ''}`}
            aria-current={activeView === 'remote' ? 'page' : undefined}
            onClick={() => onSelectView('remote')}
          >
            {t('remoteControl')}
          </button>
          <button
            type="button"
            className={`subpage-nav-tab ${activeView === 'remote-guide' ? 'active' : ''}`}
            aria-current={activeView === 'remote-guide' ? 'page' : undefined}
            onClick={() => onSelectView('remote-guide')}
          >
            {t('remoteGuideNav')}
          </button>
          <button
            type="button"
            className={`subpage-nav-tab ${activeView === 'about' ? 'active' : ''}`}
            aria-current={activeView === 'about' ? 'page' : undefined}
            onClick={() => onSelectView('about')}
          >
            {t('about')}
          </button>
        </nav>

        <div className="subpage-topbar-right">
          {hasLiveActivity ? (
            <div
              className="subpage-live-pill"
              style={
                {
                  '--live-dot-color': playbackStatus.playingTrackColor || 'var(--secondary)'
                } as CSSProperties
              }
            >
              <span className="subpage-live-dot" aria-hidden="true" />
              {playbackStatus.playingTrackName && (
                <span className="subpage-live-track">{playbackStatus.playingTrackName}</span>
              )}
              {playbackStatus.playingTrackName && playbackStatus.metronomePlaying && (
                <span className="subpage-live-sep">·</span>
              )}
              {playbackStatus.metronomePlaying && (
                <span className="subpage-live-bpm">
                  {playbackStatus.bpm} {t('bpm')}
                </span>
              )}
            </div>
          ) : (
            <span className="subpage-esc-hint" aria-hidden="true">
              ESC
            </span>
          )}
        </div>
      </header>

      <div className="subpage-content">
        <div className="subpage-content-inner">{children}</div>
      </div>
    </div>
  );
};
