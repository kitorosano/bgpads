export interface PlaybackProgressSnapshot {
  playingTrackId: string | null;
  progress: number;
  currentTime: number;
  duration: number;
}

const INITIAL_SNAPSHOT: PlaybackProgressSnapshot = {
  playingTrackId: null,
  progress: 0,
  currentTime: 0,
  duration: 0
};

type ProgressListener = (snapshot: PlaybackProgressSnapshot) => void;

class PlaybackProgressStore {
  private snapshot: PlaybackProgressSnapshot = INITIAL_SNAPSHOT;
  private readonly listeners = new Set<ProgressListener>();

  getSnapshot(): PlaybackProgressSnapshot {
    return this.snapshot;
  }

  setSnapshot(next: PlaybackProgressSnapshot): void {
    const prev = this.snapshot;
    if (
      prev.playingTrackId === next.playingTrackId &&
      prev.progress === next.progress &&
      prev.currentTime === next.currentTime &&
      prev.duration === next.duration
    ) {
      return;
    }

    this.snapshot = next;
    for (const listener of this.listeners) {
      listener(next);
    }
  }

  reset(): void {
    this.setSnapshot(INITIAL_SNAPSHOT);
  }

  subscribe(listener: ProgressListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
}

export const playbackProgressStore = new PlaybackProgressStore();
