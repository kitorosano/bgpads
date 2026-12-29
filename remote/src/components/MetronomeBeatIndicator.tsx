import {
  resolveBeatAccentLevels,
  resolveMetronomeGrouping,
  type BeatAccentLevel
} from '@bgpads/shared';
import type { CSSProperties } from 'react';
import './MetronomeBeatIndicator.css';

interface Props {
  isPlaying: boolean;
  currentBeat: number;
  timeSignature: string;
  beatAccents: number[];
  beatAccentLevels: BeatAccentLevel[];
  metronomeGrouping: number[];
  activeColor?: string;
}

const buildBeatGroups = (grouping: readonly number[]): number[][] => {
  const groups: number[][] = [];
  let offset = 0;

  for (const size of grouping) {
    const group: number[] = [];
    for (let i = 0; i < size; i += 1) {
      group.push(offset + i);
    }
    groups.push(group);
    offset += size;
  }

  return groups;
};

export function MetronomeBeatIndicator({
  isPlaying,
  currentBeat,
  timeSignature,
  beatAccents,
  beatAccentLevels,
  metronomeGrouping,
  activeColor
}: Props) {
  const levels = resolveBeatAccentLevels(beatAccentLevels, beatAccents, timeSignature);
  const grouping = resolveMetronomeGrouping(metronomeGrouping, timeSignature);
  const beatGroups = buildBeatGroups(grouping);

  const activeLevel: BeatAccentLevel = isPlaying ? (levels[currentBeat] ?? 1) : 1;
  const isCompact = levels.length > 8;

  return (
    <>
      <div
        className={`metronome-beat metronome-beat--portrait ${
          isPlaying ? `metronome-beat--playing metronome-beat--level-${activeLevel}` : ''
        }`}
        style={
          activeColor ? ({ '--metronome-color': activeColor } as CSSProperties) : undefined
        }
        aria-hidden="true"
      >
        <span key={isPlaying ? currentBeat : 'idle'} />
      </div>

      <div
        className={`metronome-beats metronome-beats--landscape ${
          isCompact ? 'metronome-beats--compact' : ''
        }`}
        style={
          activeColor ? ({ '--metronome-color': activeColor } as CSSProperties) : undefined
        }
        aria-hidden="true"
      >
        {beatGroups.map((group, groupIndex) => (
          <div key={groupIndex} className="metronome-beats__group">
            {group.map((beatIndex) => {
              const level = levels[beatIndex] ?? 1;
              const isActive = isPlaying && currentBeat === beatIndex;

              return (
                <span
                  key={beatIndex}
                  className={`metronome-beats__bar metronome-beats__bar--level-${level} ${
                    isActive ? 'metronome-beats__bar--active' : ''
                  }`}
                >
                  <span
                    className={`metronome-beats__led ${
                      level >= 3 ? 'metronome-beats__led--lit' : ''
                    }`}
                  />
                  <span
                    className={`metronome-beats__led ${
                      level >= 2 ? 'metronome-beats__led--lit' : ''
                    }`}
                  />
                  <span
                    className={`metronome-beats__led ${
                      level >= 1 ? 'metronome-beats__led--lit' : ''
                    }`}
                  />
                </span>
              );
            })}
          </div>
        ))}
      </div>
    </>
  );
}
