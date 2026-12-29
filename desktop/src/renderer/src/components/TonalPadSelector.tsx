import { TONAL_PAD_KEYS, TonalPadKey } from '@bgpads/shared';
import { useI18n } from '@renderer/hooks/useI18n';
import { useEffect, useRef, useState } from 'react';
import { useTonalPadBank } from '../hooks/useTonalPadBank';
import { useTracks } from '../hooks/useTracks';

interface TonalPadSelectorProps {
  onOpenPadSettings?: () => void;
}

export const TonalPadSelector = ({ onOpenPadSettings }: TonalPadSelectorProps) => {
  const { t } = useI18n();
  const { validation, isConfigured, isValidating } = useTonalPadBank();
  const { addTonalTrack } = useTracks();
  const [recentlyAddedKey, setRecentlyAddedKey] = useState<TonalPadKey | null>(null);
  const feedbackTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (feedbackTimeoutRef.current) {
        clearTimeout(feedbackTimeoutRef.current);
      }
    };
  }, []);

  const handleSelectKey = (key: TonalPadKey) => {
    addTonalTrack(key);
    setRecentlyAddedKey(key);

    if (feedbackTimeoutRef.current) {
      clearTimeout(feedbackTimeoutRef.current);
    }
    feedbackTimeoutRef.current = setTimeout(() => {
      setRecentlyAddedKey(null);
    }, 1200);
  };

  if (!isConfigured) {
    return (
      <div className="tonal-pad-empty-state">
        <p className="tonal-pad-empty-text">{t('tonalBankNotConfigured')}</p>
        {onOpenPadSettings && (
          <button
            type="button"
            className="hw-btn hw-btn--primary tonal-pad-setup-btn"
            onClick={onOpenPadSettings}
          >
            {t('configureTonalBank')}
          </button>
        )}
      </div>
    );
  }

  if (isValidating) {
    return (
      <div className="tonal-pad-status-state">
        <p className="tonal-pad-status-text">{t('tonalBankValidating')}</p>
      </div>
    );
  }

  const availableKeys = new Set(validation?.availableKeys ?? []);

  return (
    <div className="tonal-pad-selector-wrapper">
      <div className="tonal-pad-selector">
        {TONAL_PAD_KEYS.map((key) => {
          const isAvailable = availableKeys.has(key);
          const isRecent = recentlyAddedKey === key;

          return (
            <button
              key={key}
              type="button"
              className={`tonal-key-btn ${isRecent ? 'just-added' : ''}`}
              disabled={!isAvailable}
              onClick={() => handleSelectKey(key)}
            >
              {key}
            </button>
          );
        })}
      </div>

      {recentlyAddedKey && (
        <div className="tonal-pad-feedback" role="status" aria-live="polite">
          <span>
            ✓ {t('addedPadFeedback')} {recentlyAddedKey}
          </span>
        </div>
      )}
    </div>
  );
};
