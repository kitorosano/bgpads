import { useAppConfig } from '@renderer/hooks/useAppConfig';
import { useAudioDevices } from '@renderer/hooks/useAudioDevices';
import { useI18n } from '@renderer/hooks/useI18n';
import { useEffect, useState } from 'react';
import { MetronomeSettingsSection } from './MetronomeSettingsPage';
import { PadSettingsSection } from './PadSettingsPage';

export type SettingsTab = 'preferences' | 'pad' | 'metronome';

interface SettingsPageProps {
  activeTab?: SettingsTab;
  onTabChange?: (tab: SettingsTab) => void;
  onShortcutRecordingChange?: (isRecording: boolean) => void;
}

export const SettingsPage = ({
  activeTab: controlledTab,
  onTabChange,
  onShortcutRecordingChange
}: SettingsPageProps) => {
  const {
    theme,
    language,
    setLanguage,
    setTheme,
    tracksOutputDeviceId,
    tracksOutputDeviceLabel,
    metronomeOutputDeviceId,
    metronomeOutputDeviceLabel,
    setMetronomeOutputDevice,
    setTracksOutputDevice
  } = useAppConfig();
  const { t } = useI18n();
  const { devices, refresh, resolveOutputDevice } = useAudioDevices();
  const [isRefreshingDevices, setIsRefreshingDevices] = useState(false);
  const [internalTab, setInternalTab] = useState<SettingsTab>(controlledTab ?? 'preferences');

  const activeTab = controlledTab ?? internalTab;

  const handleSelectTab = (nextTab: SettingsTab) => {
    onShortcutRecordingChange?.(false);
    if (onTabChange) {
      onTabChange(nextTab);
    } else {
      setInternalTab(nextTab);
    }
  };

  useEffect(() => {
    if (controlledTab) {
      setInternalTab(controlledTab);
    }
  }, [controlledTab]);

  const isLightTheme = theme === 'light';
  const isEnglish = language === 'en';

  const resolvedTracksOutput = resolveOutputDevice(tracksOutputDeviceId, tracksOutputDeviceLabel);
  const resolvedMetronomeOutput = resolveOutputDevice(
    metronomeOutputDeviceId,
    metronomeOutputDeviceLabel
  );

  const selectedTracksValue =
    resolvedTracksOutput.status === 'rebound-by-label' && resolvedTracksOutput.matchedDevice
      ? resolvedTracksOutput.matchedDevice.deviceId
      : tracksOutputDeviceId || 'default';
  const selectedMetronomeValue =
    resolvedMetronomeOutput.status === 'rebound-by-label' && resolvedMetronomeOutput.matchedDevice
      ? resolvedMetronomeOutput.matchedDevice.deviceId
      : metronomeOutputDeviceId || 'default';

  const handleRefreshDevices = async () => {
    setIsRefreshingDevices(true);
    try {
      await refresh();
    } finally {
      setIsRefreshingDevices(false);
    }
  };

  const handleTracksOutputChange = (deviceId: string) => {
    if (!deviceId || deviceId === 'default') {
      setTracksOutputDevice('default', '');
      return;
    }
    const matched = devices.find((device) => device.deviceId === deviceId);
    setTracksOutputDevice(deviceId, matched?.label ?? tracksOutputDeviceLabel);
  };

  const handleMetronomeOutputChange = (deviceId: string) => {
    if (!deviceId || deviceId === 'default') {
      setMetronomeOutputDevice('default', '');
      return;
    }
    const matched = devices.find((device) => device.deviceId === deviceId);
    setMetronomeOutputDevice(deviceId, matched?.label ?? metronomeOutputDeviceLabel);
  };

  const activeTitle =
    activeTab === 'preferences'
      ? t('preferences')
      : activeTab === 'pad'
        ? t('padsSettings')
        : t('metronomeSettings');

  return (
    <div className="settings-page">
      <div className="settings-tabs-well" role="tablist" aria-label={t('preferences')}>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'preferences'}
          className={`settings-tab-btn ${activeTab === 'preferences' ? 'active' : ''}`}
          onClick={() => handleSelectTab('preferences')}
        >
          {t('preferences')}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'pad'}
          className={`settings-tab-btn ${activeTab === 'pad' ? 'active' : ''}`}
          onClick={() => handleSelectTab('pad')}
        >
          {t('padsSettings')}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'metronome'}
          className={`settings-tab-btn ${activeTab === 'metronome' ? 'active' : ''}`}
          onClick={() => handleSelectTab('metronome')}
        >
          {t('metronomeSettings')}
        </button>
      </div>

      <h1 className="settings-page-title">{activeTitle}</h1>

      {activeTab === 'preferences' && (
        <div className="settings-stack">
          <section className="settings-section-card">
            <div className="settings-control-group">
              <label className="settings-field-label">{t('theme')}</label>
              <div className="hw-segmented-well" role="group" aria-label={t('theme')}>
                <button
                  type="button"
                  className={`hw-segmented-option ${!isLightTheme ? 'active' : ''}`}
                  aria-pressed={!isLightTheme}
                  onClick={() => setTheme('dark')}
                >
                  {t('darkMode')}
                </button>
                <button
                  type="button"
                  className={`hw-segmented-option ${isLightTheme ? 'active' : ''}`}
                  aria-pressed={isLightTheme}
                  onClick={() => setTheme('light')}
                >
                  {t('lightMode')}
                </button>
              </div>
            </div>

            <div className="settings-control-group">
              <label className="settings-field-label">{t('language')}</label>
              <div className="hw-segmented-well" role="group" aria-label={t('language')}>
                <button
                  type="button"
                  className={`hw-segmented-option ${!isEnglish ? 'active' : ''}`}
                  aria-pressed={!isEnglish}
                  onClick={() => setLanguage('es')}
                >
                  Español
                </button>
                <button
                  type="button"
                  className={`hw-segmented-option ${isEnglish ? 'active' : ''}`}
                  aria-pressed={isEnglish}
                  onClick={() => setLanguage('en')}
                >
                  English
                </button>
              </div>
            </div>
          </section>

          <section className="settings-section-card">
            <div className="flex-between">
              <h2 className="settings-section-title">{t('audioOutputs')}</h2>
              <button
                type="button"
                className="hw-btn hw-btn--ghost settings-refresh-btn"
                onClick={handleRefreshDevices}
                disabled={isRefreshingDevices}
              >
                {t('refreshDevices')}
              </button>
            </div>

            <div className="settings-control-group">
              <label className="settings-field-label" htmlFor="pads-output-select">
                {t('padsOutput')}
              </label>
              <select
                id="pads-output-select"
                className="form-control"
                value={selectedTracksValue}
                onChange={(e) => handleTracksOutputChange(e.target.value)}
              >
                <option value="default">{t('defaultOutput')}</option>
                {resolvedTracksOutput.status === 'disconnected' && tracksOutputDeviceId && (
                  <option value={tracksOutputDeviceId}>
                    {tracksOutputDeviceLabel || tracksOutputDeviceId} ({t('deviceDisconnected')})
                  </option>
                )}
                {devices.map((device) => (
                  <option key={device.deviceId} value={device.deviceId}>
                    {device.label}
                  </option>
                ))}
              </select>
              {resolvedTracksOutput.status === 'disconnected' && (
                <p className="settings-device-warning">{t('deviceFallbackNotice')}</p>
              )}
            </div>

            <div className="settings-control-group">
              <label className="settings-field-label" htmlFor="metronome-output-select">
                {t('metronomeOutput')}
              </label>
              <select
                id="metronome-output-select"
                className="form-control"
                value={selectedMetronomeValue}
                onChange={(e) => handleMetronomeOutputChange(e.target.value)}
              >
                <option value="default">{t('defaultOutput')}</option>
                {resolvedMetronomeOutput.status === 'disconnected' && metronomeOutputDeviceId && (
                  <option value={metronomeOutputDeviceId}>
                    {metronomeOutputDeviceLabel || metronomeOutputDeviceId} (
                    {t('deviceDisconnected')})
                  </option>
                )}
                {devices.map((device) => (
                  <option key={device.deviceId} value={device.deviceId}>
                    {device.label}
                  </option>
                ))}
              </select>
              {resolvedMetronomeOutput.status === 'disconnected' && (
                <p className="settings-device-warning">{t('deviceFallbackNotice')}</p>
              )}
            </div>
          </section>
        </div>
      )}

      {activeTab === 'pad' && <PadSettingsSection />}
      {activeTab === 'metronome' && (
        <MetronomeSettingsSection onShortcutRecordingChange={onShortcutRecordingChange} />
      )}
    </div>
  );
};
