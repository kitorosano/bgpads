import { useAppConfig } from '@renderer/hooks/useAppConfig';
import { useI18n } from '@renderer/hooks/useI18n';
import { useTonalPadBank } from '@renderer/hooks/useTonalPadBank';
import { CROSSFADE_STEP_INCREMENT } from '../../../constants';

export const PadSettingsSection = () => {
  const { t } = useI18n();
  const {
    fadeOutDuration,
    setFadeOutDuration,
    autoAssignPositionBasedShortcuts,
    setAutoAssignPositionBasedShortcuts
  } = useAppConfig();

  const {
    tonalPadBankPath,
    validation: tonalBankValidation,
    isValidating,
    selectBank
  } = useTonalPadBank();

  const availableCount = tonalBankValidation?.availableKeys.length ?? 0;
  const missingKeys = tonalBankValidation?.missingKeys ?? [];

  return (
    <div className="settings-stack">
      <section className="settings-section-card">
        <div className="settings-control-group">
          <div className="flex-between">
            <label className="settings-field-label" htmlFor="fade-out-slider">
              {t('fadeOutDuration')}
            </label>
            <span className="metronome-value-readout">{fadeOutDuration.toFixed(1)} s</span>
          </div>
          <input
            id="fade-out-slider"
            type="range"
            min="0"
            max="10"
            step={CROSSFADE_STEP_INCREMENT}
            value={fadeOutDuration}
            onChange={(e) => setFadeOutDuration(parseFloat(e.target.value))}
          />
        </div>

        <div className="settings-toggle-row">
          <span className="settings-toggle-label">{t('autoAssignPositionBasedShortcuts')}</span>
          <button
            type="button"
            role="switch"
            aria-checked={Boolean(autoAssignPositionBasedShortcuts)}
            aria-label={t('autoAssignPositionBasedShortcuts')}
            className={`hw-switch ${autoAssignPositionBasedShortcuts ? 'active' : ''}`}
            onClick={() => setAutoAssignPositionBasedShortcuts(!autoAssignPositionBasedShortcuts)}
          >
            <span className="hw-switch-thumb" />
          </button>
        </div>
      </section>

      <section className="settings-section-card">
        <div className="flex-between">
          <h2 className="settings-section-title">{t('tonalPadBank')}</h2>
          <button
            type="button"
            className="hw-btn hw-btn--primary"
            onClick={() => void selectBank()}
          >
            {t('selectFolder')}
          </button>
        </div>

        <div className="tonal-bank-path-box" title={tonalPadBankPath ?? ''}>
          {tonalPadBankPath ? (
            <span className="tonal-bank-path-text">{tonalPadBankPath}</span>
          ) : (
            <span className="tonal-bank-path-empty">{t('noTonalPadBankSelected')}</span>
          )}
        </div>

        {isValidating && <p className="tonal-bank-status-hint">{t('validatingBank')}</p>}

        {!isValidating && tonalBankValidation && (
          <div className="tonal-bank-summary">
            {missingKeys.length === 0 ? (
              <div className="tonal-bank-pill tonal-bank-pill--ok">
                <span className="tonal-bank-dot tonal-bank-dot--ok" aria-hidden="true" />
                <span>{t('allKeysAvailable')}</span>
              </div>
            ) : (
              <>
                {availableCount > 0 && (
                  <div className="tonal-bank-pill tonal-bank-pill--ok">
                    <span className="tonal-bank-dot tonal-bank-dot--ok" aria-hidden="true" />
                    <span>
                      {t('availableKeys')}: {tonalBankValidation.availableKeys.join(' · ')}
                    </span>
                  </div>
                )}
                <div className="tonal-bank-pill tonal-bank-pill--warn">
                  <span className="tonal-bank-dot tonal-bank-dot--warn" aria-hidden="true" />
                  <span>
                    {t('missingKeys')}: {missingKeys.join(' · ')}
                  </span>
                </div>
              </>
            )}
          </div>
        )}
      </section>
    </div>
  );
};

export const PadSettingsPage = () => {
  const { t } = useI18n();

  return (
    <div className="settings-page">
      <h1 className="settings-page-title">{t('padsSettings')}</h1>
      <PadSettingsSection />
    </div>
  );
};
