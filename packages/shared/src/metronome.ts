export const METRONOME_MIN_NUMERATOR = 1;
export const METRONOME_MAX_NUMERATOR = 16;
export const METRONOME_VALID_DENOMINATORS = [2, 4, 8, 16] as const;
export type MetronomeDenominator = (typeof METRONOME_VALID_DENOMINATORS)[number];

export const DEFAULT_TIME_SIGNATURE = '4/4';

export const BEAT_ACCENT_LEVELS = [0, 1, 2, 3] as const;
/** 0 = mute, 1 = normal/weak, 2 = secondary accent, 3 = primary accent */
export type BeatAccentLevel = (typeof BEAT_ACCENT_LEVELS)[number];

/** Ticks per beat slot: 1 = off, 2 = duple, 3 = triplet, 4 = quadruple */
export const METRONOME_SUBDIVISIONS = [1, 2, 3, 4] as const;
export type MetronomeSubdivision = (typeof METRONOME_SUBDIVISIONS)[number];
export const DEFAULT_METRONOME_SUBDIVISION: MetronomeSubdivision = 1;

/** 'auto' => 'dotted' for compound meters (6/8, 9/8, 12/8, 6/16...), 'beat' otherwise */
export const METRONOME_PULSE_MODES = ['auto', 'beat', 'dotted'] as const;
export type MetronomePulseMode = (typeof METRONOME_PULSE_MODES)[number];
export const DEFAULT_METRONOME_PULSE_MODE: MetronomePulseMode = 'auto';
export type ResolvedBpmUnit = 'beat' | 'dotted';

export type MeterType = 'simple' | 'compound' | 'odd';

export interface ParsedMeter {
  timeSignature: string;
  numerator: number;
  denominator: MetronomeDenominator;
  meterType: MeterType;
  defaultGrouping: number[];
  defaultAccentLevels: BeatAccentLevel[];
  groupingPresets: number[][];
}

export const MIN_METRONOME_VOLUME = 0;
export const MAX_METRONOME_VOLUME = 1;
export const DEFAULT_METRONOME_VOLUME = 0.5;
export const METRONOME_VOLUME_STEP_INCREMENT = 0.05;

export const QUICK_TIME_SIGNATURES = ['2/4', '3/4', '4/4', '6/8'] as const;
export const COMMON_TIME_SIGNATURES = [
  '2/4',
  '3/4',
  '4/4',
  '6/8',
  '9/8',
  '12/8',
  '5/4',
  '5/8',
  '7/8',
  '2/2'
] as const;

const TIME_SIGNATURE_PATTERN = /^([1-9]\d?)\/(2|4|8|16)$/;

const isMetronomeDenominator = (value: number): value is MetronomeDenominator => {
  return (METRONOME_VALID_DENOMINATORS as readonly number[]).includes(value);
};

export const classifyMeter = (numerator: number, denominator: MetronomeDenominator): MeterType => {
  const isCompound =
    (denominator === 8 || denominator === 16) && numerator >= 6 && numerator % 3 === 0;
  if (isCompound) {
    return 'compound';
  }

  if (numerator === 5 || numerator === 7 || numerator === 11 || numerator === 13) {
    return 'odd';
  }

  return 'simple';
};

export const buildAccentLevelsFromGroups = (groups: readonly number[]): BeatAccentLevel[] => {
  const levels: BeatAccentLevel[] = [];
  let validGroupIndex = 0;

  for (const groupSize of groups) {
    if (!Number.isInteger(groupSize) || groupSize <= 0) {
      continue;
    }

    for (let i = 0; i < groupSize; i += 1) {
      if (i === 0) {
        levels.push(validGroupIndex === 0 ? 3 : 2);
      } else {
        levels.push(1);
      }
    }

    validGroupIndex += 1;
  }

  return levels;
};

export const buildDottedOnlyAccentLevels = (groups: readonly number[]): BeatAccentLevel[] => {
  const levels: BeatAccentLevel[] = [];
  let validGroupIndex = 0;

  for (const groupSize of groups) {
    if (!Number.isInteger(groupSize) || groupSize <= 0) {
      continue;
    }

    for (let i = 0; i < groupSize; i += 1) {
      if (i === 0) {
        levels.push(validGroupIndex === 0 ? 3 : 2);
      } else {
        levels.push(0);
      }
    }

    validGroupIndex += 1;
  }

  return levels;
};

export const nextAccentLevel = (level: BeatAccentLevel): BeatAccentLevel => {
  return ((level + 1) % 4) as BeatAccentLevel;
};

const getGroupingPresets = (
  numerator: number,
  denominator: MetronomeDenominator,
  meterType: MeterType
): number[][] => {
  if (meterType === 'compound') {
    return [Array.from({ length: numerator / 3 }, () => 3)];
  }

  switch (numerator) {
    case 2:
      return [[2]];
    case 3:
      return [[3]];
    case 4:
      return [[2, 2], [4]];
    case 5:
      return [
        [3, 2],
        [2, 3]
      ];
    case 6:
      return [
        [3, 3],
        [2, 2, 2]
      ];
    case 7:
      return denominator === 8 || denominator === 16
        ? [
            [2, 2, 3],
            [3, 2, 2],
            [2, 3, 2]
          ]
        : [
            [4, 3],
            [3, 4],
            [2, 2, 3]
          ];
    case 11:
      return denominator === 8 || denominator === 16
        ? [
            [3, 3, 3, 2],
            [2, 3, 3, 3]
          ]
        : [[11]];
    default:
      return [[numerator]];
  }
};

const buildParsedMeter = (numerator: number, denominator: MetronomeDenominator): ParsedMeter => {
  const meterType = classifyMeter(numerator, denominator);
  const groupingPresets = getGroupingPresets(numerator, denominator, meterType);
  const defaultGrouping = [...groupingPresets[0]];
  const defaultAccentLevels = buildAccentLevelsFromGroups(defaultGrouping);

  return {
    timeSignature: `${numerator}/${denominator}`,
    numerator,
    denominator,
    meterType,
    defaultGrouping,
    defaultAccentLevels,
    groupingPresets
  };
};

export const tryParseTimeSignature = (value: unknown): ParsedMeter | null => {
  if (typeof value !== 'string') return null;

  const match = TIME_SIGNATURE_PATTERN.exec(value);
  if (!match) return null;

  const numerator = Number.parseInt(match[1], 10);
  const denominator = Number.parseInt(match[2], 10);

  if (
    !Number.isInteger(numerator) ||
    numerator < METRONOME_MIN_NUMERATOR ||
    numerator > METRONOME_MAX_NUMERATOR ||
    !isMetronomeDenominator(denominator)
  ) {
    return null;
  }

  return buildParsedMeter(numerator, denominator);
};

export const parseTimeSignature = (timeSignature: string): ParsedMeter => {
  return tryParseTimeSignature(timeSignature) ?? buildParsedMeter(4, 4);
};

export const resolveBpmUnit = (
  meterType: MeterType,
  pulseMode: MetronomePulseMode
): ResolvedBpmUnit => {
  if (pulseMode === 'beat') return 'beat';
  if (pulseMode === 'dotted') return meterType === 'compound' ? 'dotted' : 'beat';
  return meterType === 'compound' ? 'dotted' : 'beat';
};

export const getSecondsPerBeatSlot = (
  bpm: number,
  meterType: MeterType,
  pulseMode: MetronomePulseMode
): number => {
  return resolveBpmUnit(meterType, pulseMode) === 'dotted' ? 60.0 / (bpm * 3) : 60.0 / bpm;
};

export const getSecondsPerTick = (
  bpm: number,
  meterType: MeterType,
  pulseMode: MetronomePulseMode,
  subdivision: MetronomeSubdivision
): number => {
  return getSecondsPerBeatSlot(bpm, meterType, pulseMode) / subdivision;
};

export const deriveLegacyBeatAccents = (levels: readonly BeatAccentLevel[]): number[] => {
  const accents: number[] = [];
  for (let i = 0; i < levels.length; i += 1) {
    if (levels[i] >= 2) {
      accents.push(i);
    }
  }
  return accents;
};

export const migrateBeatAccentsToLevels = (
  legacyBeatAccents: readonly number[] | undefined,
  timeSignature: string
): BeatAccentLevel[] => {
  const parsed = parseTimeSignature(timeSignature);

  if (
    !legacyBeatAccents ||
    (legacyBeatAccents.length === 1 && legacyBeatAccents[0] === 0)
  ) {
    return [...parsed.defaultAccentLevels];
  }

  const validIndices = new Set<number>();
  for (const index of legacyBeatAccents) {
    if (Number.isInteger(index) && index >= 0 && index < parsed.numerator) {
      validIndices.add(index);
    }
  }

  let primaryIndex = -1;
  if (validIndices.has(0)) {
    primaryIndex = 0;
  } else if (validIndices.size > 0) {
    primaryIndex = Math.min(...validIndices);
  }

  const levels: BeatAccentLevel[] = [];
  for (let i = 0; i < parsed.numerator; i += 1) {
    if (i === primaryIndex) {
      levels.push(3);
    } else if (validIndices.has(i)) {
      levels.push(2);
    } else {
      levels.push(1);
    }
  }

  return levels;
};

export const isValidTimeSignature = (value: unknown): value is string => {
  return tryParseTimeSignature(value) !== null;
};

export const isValidBeatAccentLevels = (
  value: unknown,
  expectedLength?: number
): value is BeatAccentLevel[] => {
  if (!Array.isArray(value)) return false;

  if (expectedLength !== undefined) {
    if (
      !Number.isInteger(expectedLength) ||
      expectedLength < METRONOME_MIN_NUMERATOR ||
      expectedLength > METRONOME_MAX_NUMERATOR ||
      value.length !== expectedLength
    ) {
      return false;
    }
  } else if (
    value.length < METRONOME_MIN_NUMERATOR ||
    value.length > METRONOME_MAX_NUMERATOR
  ) {
    return false;
  }

  return value.every(
    (level) =>
      typeof level === 'number' && (BEAT_ACCENT_LEVELS as readonly number[]).includes(level)
  );
};

export const isValidGrouping = (value: unknown, numerator: number): value is number[] => {
  if (
    !Number.isInteger(numerator) ||
    numerator < METRONOME_MIN_NUMERATOR ||
    numerator > METRONOME_MAX_NUMERATOR
  ) {
    return false;
  }

  if (!Array.isArray(value) || value.length === 0) return false;

  let sum = 0;
  for (const group of value) {
    if (typeof group !== 'number' || !Number.isInteger(group) || group < 1) {
      return false;
    }
    sum += group;
  }

  return sum === numerator;
};

export const isValidSubdivision = (value: unknown): value is MetronomeSubdivision => {
  return (
    typeof value === 'number' && (METRONOME_SUBDIVISIONS as readonly number[]).includes(value)
  );
};

export const isValidPulseMode = (value: unknown): value is MetronomePulseMode => {
  return (
    typeof value === 'string' && (METRONOME_PULSE_MODES as readonly string[]).includes(value)
  );
};

export const isValidMetronomeVolume = (value: unknown): value is number => {
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    value >= MIN_METRONOME_VOLUME &&
    value <= MAX_METRONOME_VOLUME
  );
};

export const resolveBeatAccentLevels = (
  beatAccentLevels: unknown,
  legacyBeatAccents: readonly number[] | undefined,
  timeSignature: string
): BeatAccentLevel[] => {
  const parsed = parseTimeSignature(timeSignature);
  if (isValidBeatAccentLevels(beatAccentLevels, parsed.numerator)) {
    return [...beatAccentLevels];
  }
  return migrateBeatAccentsToLevels(legacyBeatAccents, parsed.timeSignature);
};

export const resolveMetronomeGrouping = (grouping: unknown, timeSignature: string): number[] => {
  const parsed = parseTimeSignature(timeSignature);
  if (isValidGrouping(grouping, parsed.numerator)) {
    return [...grouping];
  }
  return [...parsed.defaultGrouping];
};
