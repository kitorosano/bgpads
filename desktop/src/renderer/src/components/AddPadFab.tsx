import { useI18n } from '@renderer/hooks/useI18n';
import { useTonalPadBank } from '@renderer/hooks/useTonalPadBank';
import { useEffect, useRef, useState } from 'react';
import { TonalPadSelector } from './TonalPadSelector';

interface AddPadFabProps {
  onAddFiles: () => void | Promise<void>;
  onOpenPadSettings?: () => void;
}

type AddPadFabView = 'closed' | 'menu' | 'tonal';

export const AddPadFab = ({ onAddFiles, onOpenPadSettings }: AddPadFabProps) => {
  const { t } = useI18n();
  const { isConfigured } = useTonalPadBank();
  const [view, setView] = useState<AddPadFabView>('closed');
  const containerRef = useRef<HTMLDivElement>(null);

  const isOpen = view !== 'closed';

  const handleAddFiles = async () => {
    setView('closed');
    await onAddFiles();
  };

  const handleOpenSettings = () => {
    setView('closed');
    onOpenPadSettings?.();
  };

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setView('closed');
      }
    };

    const handlePointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setView('closed');
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handlePointerDown);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handlePointerDown);
    };
  }, [isOpen]);

  return (
    <div ref={containerRef} className="add-pad-fab">
      {view === 'menu' && (
        <div className="add-pad-fab-panel add-pad-fab-panel--menu" role="menu">
          <button
            type="button"
            role="menuitem"
            className="add-pad-action-row"
            onClick={() => void handleAddFiles()}
          >
            <span className="add-pad-action-icon" aria-hidden="true">
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M9 18V5l12-2v13" />
                <circle cx="6" cy="18" r="3" />
                <circle cx="18" cy="16" r="3" />
              </svg>
            </span>
            <span className="add-pad-action-text">
              <span className="add-pad-action-title">{t('addAudioFile')}</span>
              <span className="add-pad-action-subtitle">{t('addAudioFileDesc')}</span>
            </span>
          </button>

          <button
            type="button"
            role="menuitem"
            className="add-pad-action-row"
            onClick={() => setView('tonal')}
          >
            <span className="add-pad-action-icon" aria-hidden="true">
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <rect x="3" y="3" width="7" height="7" rx="1" />
                <rect x="14" y="3" width="7" height="7" rx="1" />
                <rect x="14" y="14" width="7" height="7" rx="1" />
                <rect x="3" y="14" width="7" height="7" rx="1" />
              </svg>
            </span>
            <span className="add-pad-action-text">
              <span className="add-pad-action-title-row">
                <span className="add-pad-action-title">{t('addTonalPad')}</span>
                {!isConfigured && (
                  <span className="add-pad-status-badge">{t('tonalBankSetupRequired')}</span>
                )}
              </span>
              <span className="add-pad-action-subtitle">{t('addTonalPadDesc')}</span>
            </span>
          </button>
        </div>
      )}

      {view === 'tonal' && (
        <div
          className="add-pad-fab-panel add-pad-fab-panel--tonal"
          role="dialog"
          aria-label={t('addTonalPad')}
        >
          <div className="add-pad-popover-header">
            <button
              type="button"
              className="add-pad-back-btn"
              onClick={() => setView('menu')}
              aria-label={t('back')}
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
                <line x1="19" y1="12" x2="5" y2="12" />
                <polyline points="12 19 5 12 12 5" />
              </svg>
            </button>
            <span className="add-pad-popover-label">{t('tonalPadTitle')}</span>
          </div>

          <TonalPadSelector
            onOpenPadSettings={onOpenPadSettings ? handleOpenSettings : undefined}
          />
        </div>
      )}

      <button
        type="button"
        className={`add-pad-fab-button ${isOpen ? 'open' : ''}`}
        aria-label={isOpen ? t('closeAddPadMenu') : t('addPad')}
        aria-expanded={isOpen}
        onClick={() => setView((current) => (current === 'closed' ? 'menu' : 'closed'))}
      >
        <svg
          className="add-pad-fab-icon"
          width="22"
          height="22"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <line x1="12" y1="5" x2="12" y2="19" />
          <line x1="5" y1="12" x2="19" y2="12" />
        </svg>
      </button>
    </div>
  );
};
