import { useI18n } from '@renderer/hooks/useI18n';
import type {
  MissingFileItem,
  MissingFilesModalMode,
  MissingFilesSearchSummary
} from '@renderer/hooks/useMissingFiles';
import { useEffect } from 'react';

interface MissingFilesModalProps {
  mode: MissingFilesModalMode;
  items: MissingFileItem[];
  hasTonalWithoutBank: boolean;
  lastSearchSummary: MissingFilesSearchSummary | null;
  isSearching?: boolean;
  focusedTrackId?: string | null;
  onReplaceItem: (trackId: string) => void;
  onToggleRemoveItem: (trackId: string) => void;
  onSearchInFolder: () => void;
  onOpenPadSettings?: () => void;
  onConfirm: () => void;
  onDismiss: () => void;
}

export const MissingFilesModal = ({
  mode,
  items,
  hasTonalWithoutBank,
  lastSearchSummary,
  isSearching = false,
  focusedTrackId = null,
  onReplaceItem,
  onToggleRemoveItem,
  onSearchInFolder,
  onOpenPadSettings,
  onConfirm,
  onDismiss
}: MissingFilesModalProps) => {
  const { t } = useI18n();

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onDismiss();
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [onDismiss]);

  const unresolvedCount = items.filter((item) => item.resolution.action === 'keep').length;
  const relocatedCount = items.filter((item) => item.resolution.action === 'replace').length;
  const removedCount = items.filter((item) => item.resolution.action === 'remove').length;

  const summaryText = lastSearchSummary
    ? t('missingFilesSearchSummary')
        .replace('{found}', String(lastSearchSummary.found))
        .replace('{total}', String(lastSearchSummary.total))
    : null;

  return (
    <div className="missing-files-backdrop" onClick={onDismiss}>
      <div
        className="missing-files-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="missing-files-modal-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="missing-files-header">
          <div className="missing-files-title-group">
            <span className="missing-files-title-icon" aria-hidden="true">
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
                <line x1="12" y1="9" x2="12" y2="13" />
                <line x1="12" y1="17" x2="12.01" y2="17" />
              </svg>
            </span>
            <h2 id="missing-files-modal-title" className="missing-files-title">
              {t('missingFilesTitle')}
            </h2>
            {items.length > 0 && (
              <span
                className="missing-files-count-badge"
                aria-label={`${unresolvedCount} ${t('missingFilesStatusMissing')}`}
              >
                {items.length}
              </span>
            )}
          </div>
          <button
            type="button"
            className="context-menu-close"
            onClick={onDismiss}
            aria-label={t('close')}
          >
            <svg
              width="16"
              height="16"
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

        <p className="missing-files-description">
          {mode === 'import' ? t('missingFilesImportDesc') : t('missingFilesStartupDesc')}
        </p>

        {hasTonalWithoutBank && (
          <div className="missing-files-tonal-banner" role="alert">
            <div className="missing-files-tonal-banner-text">
              <span className="tonal-bank-dot tonal-bank-dot--warn" aria-hidden="true" />
              <span>{t('missingFilesTonalBankWarning')}</span>
            </div>
            {onOpenPadSettings && (
              <button
                type="button"
                className="hw-btn hw-btn--ghost missing-files-banner-btn"
                onClick={onOpenPadSettings}
              >
                {t('configureTonalBank')}
              </button>
            )}
          </div>
        )}

        {items.length > 0 && (
          <>
            <div className="missing-files-toolbar">
              <button
                type="button"
                className="hw-btn hw-btn--ghost missing-files-search-btn"
                onClick={onSearchInFolder}
                disabled={isSearching || unresolvedCount === 0}
              >
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
                  <circle cx="11" cy="13" r="3" />
                  <line x1="15.5" y1="17.5" x2="13.2" y2="15.2" />
                </svg>
                {isSearching ? t('missingFilesSearching') : t('missingFilesSearchInFolder')}
              </button>

              {summaryText && lastSearchSummary && (
                <span className="missing-files-search-summary" title={lastSearchSummary.directory}>
                  {summaryText}
                </span>
              )}
            </div>

            <div className="missing-files-list" role="list">
              {items.map((item) => {
                const isRelocated = item.resolution.action === 'replace';
                const isRemove = item.resolution.action === 'remove';
                const isFocused = focusedTrackId === item.trackId;
                const rowClasses = [
                  'missing-file-row',
                  isRelocated ? 'is-relocated' : '',
                  isRemove ? 'is-remove' : '',
                  isFocused ? 'is-focused' : ''
                ]
                  .filter(Boolean)
                  .join(' ');

                return (
                  <div key={item.trackId} className={rowClasses} role="listitem">
                    <div className="missing-file-info">
                      <div className="missing-file-name-row">
                        <span className="missing-file-name" title={item.name}>
                          {item.name}
                        </span>
                        <span
                          className={`missing-status-pill ${
                            isRelocated
                              ? 'missing-status-pill--relocated'
                              : isRemove
                                ? 'missing-status-pill--remove'
                                : 'missing-status-pill--missing'
                          }`}
                        >
                          {isRelocated
                            ? t('missingFilesStatusRelocated')
                            : isRemove
                              ? t('missingFilesStatusRemove')
                              : t('missingFilesStatusMissing')}
                        </span>
                      </div>

                      <span className="missing-file-path" title={item.originalPath}>
                        {item.originalPath}
                      </span>

                      {item.resolution.action === 'replace' && (
                        <span className="missing-file-new-path" title={item.resolution.newPath}>
                          → {item.resolution.newPath}
                        </span>
                      )}
                    </div>

                    <div className="missing-file-actions">
                      <button
                        type="button"
                        className="hw-btn hw-btn--ghost missing-row-btn"
                        onClick={() => onReplaceItem(item.trackId)}
                      >
                        {t('missingFilesReplace')}
                      </button>
                      <button
                        type="button"
                        className={`hw-btn missing-row-btn ${
                          isRemove ? 'hw-btn--ghost' : 'hw-btn--danger'
                        }`}
                        onClick={() => onToggleRemoveItem(item.trackId)}
                        disabled={item.isActive}
                        title={item.isActive ? t('missingFilesActiveCannotRemove') : undefined}
                      >
                        {isRemove ? t('missingFilesRestorePad') : t('missingFilesRemovePad')}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}

        <div className="missing-files-footer">
          <div className="missing-files-footer-meta">
            {items.length > 0 && (
              <span>
                {t('missingFilesSummaryCounts')
                  .replace('{relocated}', String(relocatedCount))
                  .replace('{removed}', String(removedCount))
                  .replace('{missing}', String(unresolvedCount))}
              </span>
            )}
          </div>
          <div className="missing-files-footer-actions">
            <button type="button" className="hw-btn hw-btn--ghost" onClick={onDismiss}>
              {mode === 'import' ? t('missingFilesCancel') : t('missingFilesIgnoreForNow')}
            </button>
            <button type="button" className="hw-btn hw-btn--primary" onClick={onConfirm}>
              {mode === 'import' ? t('missingFilesImportSetlist') : t('missingFilesApplyChanges')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
