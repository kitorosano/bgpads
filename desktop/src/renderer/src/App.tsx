import { useCallback, useEffect, useState } from 'react';
import { DesktopSubView, LivePlaybackStatus, SubpageShell } from './components/SubpageShell';
import { AboutPage } from './pages/AboutPage';
import { MainPage } from './pages/MainPage';
import { RemoteConnectionPage } from './pages/RemoteConnectionPage';
import { RemoteGuidePage } from './pages/RemoteGuidePage';
import { SettingsPage, SettingsTab } from './pages/SettingsPage';

type AppView = 'pads' | DesktopSubView;

const INITIAL_PLAYBACK_STATUS: LivePlaybackStatus = {
  playingTrackName: null,
  playingTrackColor: null,
  metronomePlaying: false,
  bpm: 120
};

function App(): React.JSX.Element {
  const [activeView, setActiveView] = useState<AppView>('pads');
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('preferences');
  const [isRecordingSettingsShortcut, setIsRecordingSettingsShortcut] = useState(false);
  const [playbackStatus, setPlaybackStatus] = useState<LivePlaybackStatus>(INITIAL_PLAYBACK_STATUS);

  const handleOpenPadSettings = useCallback(() => {
    setSettingsTab('pad');
    setActiveView('settings');
  }, []);

  const handleSelectSubView = useCallback((view: DesktopSubView) => {
    setIsRecordingSettingsShortcut(false);
    setActiveView(view);
  }, []);

  const handleBackToPads = useCallback(() => {
    setIsRecordingSettingsShortcut(false);
    setActiveView('pads');
  }, []);

  useEffect(() => {
    const removeOpenSettings = window.api.onMenuOpenSettings(() => {
      setSettingsTab('preferences');
      setActiveView('settings');
    });

    const removeOpenRemote = window.api.onMenuOpenRemote(() => {
      setIsRecordingSettingsShortcut(false);
      setActiveView('remote');
    });

    const removeOpenRemoteGuide = window.api.onMenuOpenRemoteGuide(() => {
      setIsRecordingSettingsShortcut(false);
      setActiveView('remote-guide');
    });

    const removeOpenAbout = window.api.onMenuOpenAbout(() => {
      setIsRecordingSettingsShortcut(false);
      setActiveView('about');
    });

    const removeAddAudio = window.api.onMenuAddAudio(() => {
      setIsRecordingSettingsShortcut(false);
      setActiveView('pads');
    });

    const removeClearPads = window.api.onMenuClearPads(() => {
      setIsRecordingSettingsShortcut(false);
      setActiveView('pads');
    });

    const removeImportTracks = window.api.onMenuImportTracks(() => {
      setIsRecordingSettingsShortcut(false);
      setActiveView('pads');
    });

    return () => {
      removeOpenSettings();
      removeOpenRemote();
      removeOpenRemoteGuide();
      removeOpenAbout();
      removeAddAudio();
      removeClearPads();
      removeImportTracks();
    };
  }, []);

  useEffect(() => {
    if (activeView === 'pads') return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (isRecordingSettingsShortcut) return;

      const target = event.target;
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement
      ) {
        return;
      }

      setActiveView('pads');
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeView, isRecordingSettingsShortcut]);

  return (
    <div className="app-shell">
      <div className="pads-view-host" hidden={activeView !== 'pads'}>
        <MainPage
          isActiveView={activeView === 'pads'}
          onOpenPadSettings={handleOpenPadSettings}
          onPlaybackStatusChange={setPlaybackStatus}
        />
      </div>

      {activeView !== 'pads' && (
        <SubpageShell
          activeView={activeView}
          onSelectView={handleSelectSubView}
          onBack={handleBackToPads}
          playbackStatus={playbackStatus}
        >
          {activeView === 'settings' && (
            <SettingsPage
              activeTab={settingsTab}
              onTabChange={setSettingsTab}
              onShortcutRecordingChange={setIsRecordingSettingsShortcut}
            />
          )}
          {activeView === 'remote' && (
            <RemoteConnectionPage onOpenGuide={() => handleSelectSubView('remote-guide')} />
          )}
          {activeView === 'remote-guide' && (
            <RemoteGuidePage onOpenRemote={() => handleSelectSubView('remote')} />
          )}
          {activeView === 'about' && <AboutPage />}
        </SubpageShell>
      )}
    </div>
  );
}

export default App;
