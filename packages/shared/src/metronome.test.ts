import { describe, expect, it } from 'vitest';
import { MIN_BPM } from './audio.js';
import {
  BEAT_ACCENT_LEVELS,
  buildAccentLevelsFromGroups,
  buildDottedOnlyAccentLevels,
  classifyMeter,
  COMMON_TIME_SIGNATURES,
  DEFAULT_METRONOME_PULSE_MODE,
  DEFAULT_METRONOME_SUBDIVISION,
  DEFAULT_METRONOME_VOLUME,
  DEFAULT_TIME_SIGNATURE,
  deriveLegacyBeatAccents,
  getSecondsPerBeatSlot,
  getSecondsPerTick,
  isValidBeatAccentLevels,
  isValidGrouping,
  isValidMetronomeVolume,
  isValidPulseMode,
  isValidSubdivision,
  isValidTimeSignature,
  MAX_METRONOME_VOLUME,
  METRONOME_MAX_NUMERATOR,
  METRONOME_MIN_NUMERATOR,
  METRONOME_PULSE_MODES,
  METRONOME_SUBDIVISIONS,
  METRONOME_VALID_DENOMINATORS,
  METRONOME_VOLUME_STEP_INCREMENT,
  migrateBeatAccentsToLevels,
  MIN_METRONOME_VOLUME,
  nextAccentLevel,
  parseTimeSignature,
  QUICK_TIME_SIGNATURES,
  resolveBeatAccentLevels,
  resolveBpmUnit,
  resolveMetronomeGrouping,
  tryParseTimeSignature,
  type BeatAccentLevel,
  type MeterType,
  type MetronomeDenominator,
  type MetronomePulseMode,
  type MetronomeSubdivision
} from './metronome.js';

describe('metronome constants', () => {
  it('should expose Fase 3 musical defaults and bounds', () => {
    expect(MIN_BPM).toBe(30);
    expect(METRONOME_MIN_NUMERATOR).toBe(1);
    expect(METRONOME_MAX_NUMERATOR).toBe(16);
    expect(METRONOME_VALID_DENOMINATORS).toEqual([2, 4, 8, 16]);
    expect(DEFAULT_TIME_SIGNATURE).toBe('4/4');
    expect(BEAT_ACCENT_LEVELS).toEqual([0, 1, 2, 3]);
    expect(METRONOME_SUBDIVISIONS).toEqual([1, 2, 3, 4]);
    expect(DEFAULT_METRONOME_SUBDIVISION).toBe(1);
    expect(METRONOME_PULSE_MODES).toEqual(['auto', 'beat', 'dotted']);
    expect(DEFAULT_METRONOME_PULSE_MODE).toBe('auto');
    expect(MIN_METRONOME_VOLUME).toBe(0);
    expect(MAX_METRONOME_VOLUME).toBe(1);
    expect(DEFAULT_METRONOME_VOLUME).toBe(0.5);
    expect(METRONOME_VOLUME_STEP_INCREMENT).toBe(0.05);
    expect(QUICK_TIME_SIGNATURES).toEqual(['2/4', '3/4', '4/4', '6/8']);
    expect(COMMON_TIME_SIGNATURES).toEqual([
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
    ]);
  });
});

describe('classifyMeter', () => {
  it.each<[number, MetronomeDenominator, MeterType]>([
    [2, 4, 'simple'],
    [2, 2, 'simple'],
    [3, 4, 'simple'],
    [3, 8, 'simple'],
    [4, 4, 'simple'],
    [4, 8, 'simple'],
    [6, 4, 'simple'],
    [6, 2, 'simple'],
    [9, 4, 'simple'],
    [12, 4, 'simple'],
    [6, 8, 'compound'],
    [6, 16, 'compound'],
    [9, 8, 'compound'],
    [9, 16, 'compound'],
    [12, 8, 'compound'],
    [12, 16, 'compound'],
    [15, 8, 'compound'],
    [15, 16, 'compound'],
    [5, 4, 'odd'],
    [5, 8, 'odd'],
    [5, 16, 'odd'],
    [7, 4, 'odd'],
    [7, 8, 'odd'],
    [7, 16, 'odd'],
    [11, 8, 'odd'],
    [13, 8, 'odd']
  ])('should classify %d/%d as %s', (numerator, denominator, expected) => {
    expect(classifyMeter(numerator, denominator)).toBe(expected);
  });
});

describe('buildAccentLevelsFromGroups & accent helpers', () => {
  it('should build primary, secondary, and normal accent levels from groups', () => {
    expect(buildAccentLevelsFromGroups([2])).toEqual([3, 1]);
    expect(buildAccentLevelsFromGroups([3])).toEqual([3, 1, 1]);
    expect(buildAccentLevelsFromGroups([2, 2])).toEqual([3, 1, 2, 1]);
    expect(buildAccentLevelsFromGroups([3, 3])).toEqual([3, 1, 1, 2, 1, 1]);
    expect(buildAccentLevelsFromGroups([2, 2, 3])).toEqual([3, 1, 2, 1, 2, 1, 1]);
    expect(buildAccentLevelsFromGroups([1])).toEqual([3]);
    expect(buildAccentLevelsFromGroups([])).toEqual([]);
  });

  it('should ignore non-positive or non-integer group entries', () => {
    expect(buildAccentLevelsFromGroups([0, 2, -1, 1.5, 3])).toEqual([3, 1, 2, 1, 1]);
  });

  it('should build compound dotted-only accent levels with muted inner slots', () => {
    expect(buildDottedOnlyAccentLevels([3, 3])).toEqual([3, 0, 0, 2, 0, 0]);
    expect(buildDottedOnlyAccentLevels([3, 3, 3])).toEqual([3, 0, 0, 2, 0, 0, 2, 0, 0]);
    expect(buildDottedOnlyAccentLevels([3, 2])).toEqual([3, 0, 0, 2, 0]);
  });

  it('should cycle accent levels 0 -> 1 -> 2 -> 3 -> 0', () => {
    expect(nextAccentLevel(0)).toBe(1);
    expect(nextAccentLevel(1)).toBe(2);
    expect(nextAccentLevel(2)).toBe(3);
    expect(nextAccentLevel(3)).toBe(0);
  });
});

describe('parseTimeSignature & tryParseTimeSignature', () => {
  it.each<{
    input: string;
    numerator: number;
    denominator: MetronomeDenominator;
    meterType: MeterType;
    defaultGrouping: number[];
    groupingPresets: number[][];
    defaultAccentLevels: BeatAccentLevel[];
  }>([
    {
      input: '2/4',
      numerator: 2,
      denominator: 4,
      meterType: 'simple',
      defaultGrouping: [2],
      groupingPresets: [[2]],
      defaultAccentLevels: [3, 1]
    },
    {
      input: '2/2',
      numerator: 2,
      denominator: 2,
      meterType: 'simple',
      defaultGrouping: [2],
      groupingPresets: [[2]],
      defaultAccentLevels: [3, 1]
    },
    {
      input: '3/4',
      numerator: 3,
      denominator: 4,
      meterType: 'simple',
      defaultGrouping: [3],
      groupingPresets: [[3]],
      defaultAccentLevels: [3, 1, 1]
    },
    {
      input: '3/2',
      numerator: 3,
      denominator: 2,
      meterType: 'simple',
      defaultGrouping: [3],
      groupingPresets: [[3]],
      defaultAccentLevels: [3, 1, 1]
    },
    {
      input: '3/8',
      numerator: 3,
      denominator: 8,
      meterType: 'simple',
      defaultGrouping: [3],
      groupingPresets: [[3]],
      defaultAccentLevels: [3, 1, 1]
    },
    {
      input: '4/4',
      numerator: 4,
      denominator: 4,
      meterType: 'simple',
      defaultGrouping: [2, 2],
      groupingPresets: [[2, 2], [4]],
      defaultAccentLevels: [3, 1, 2, 1]
    },
    {
      input: '4/2',
      numerator: 4,
      denominator: 2,
      meterType: 'simple',
      defaultGrouping: [2, 2],
      groupingPresets: [[2, 2], [4]],
      defaultAccentLevels: [3, 1, 2, 1]
    },
    {
      input: '4/8',
      numerator: 4,
      denominator: 8,
      meterType: 'simple',
      defaultGrouping: [2, 2],
      groupingPresets: [[2, 2], [4]],
      defaultAccentLevels: [3, 1, 2, 1]
    },
    {
      input: '5/4',
      numerator: 5,
      denominator: 4,
      meterType: 'odd',
      defaultGrouping: [3, 2],
      groupingPresets: [
        [3, 2],
        [2, 3]
      ],
      defaultAccentLevels: [3, 1, 1, 2, 1]
    },
    {
      input: '6/4',
      numerator: 6,
      denominator: 4,
      meterType: 'simple',
      defaultGrouping: [3, 3],
      groupingPresets: [
        [3, 3],
        [2, 2, 2]
      ],
      defaultAccentLevels: [3, 1, 1, 2, 1, 1]
    },
    {
      input: '7/4',
      numerator: 7,
      denominator: 4,
      meterType: 'odd',
      defaultGrouping: [4, 3],
      groupingPresets: [
        [4, 3],
        [3, 4],
        [2, 2, 3]
      ],
      defaultAccentLevels: [3, 1, 1, 1, 2, 1, 1]
    },
    {
      input: '6/8',
      numerator: 6,
      denominator: 8,
      meterType: 'compound',
      defaultGrouping: [3, 3],
      groupingPresets: [[3, 3]],
      defaultAccentLevels: [3, 1, 1, 2, 1, 1]
    },
    {
      input: '6/16',
      numerator: 6,
      denominator: 16,
      meterType: 'compound',
      defaultGrouping: [3, 3],
      groupingPresets: [[3, 3]],
      defaultAccentLevels: [3, 1, 1, 2, 1, 1]
    },
    {
      input: '9/8',
      numerator: 9,
      denominator: 8,
      meterType: 'compound',
      defaultGrouping: [3, 3, 3],
      groupingPresets: [[3, 3, 3]],
      defaultAccentLevels: [3, 1, 1, 2, 1, 1, 2, 1, 1]
    },
    {
      input: '9/16',
      numerator: 9,
      denominator: 16,
      meterType: 'compound',
      defaultGrouping: [3, 3, 3],
      groupingPresets: [[3, 3, 3]],
      defaultAccentLevels: [3, 1, 1, 2, 1, 1, 2, 1, 1]
    },
    {
      input: '12/8',
      numerator: 12,
      denominator: 8,
      meterType: 'compound',
      defaultGrouping: [3, 3, 3, 3],
      groupingPresets: [[3, 3, 3, 3]],
      defaultAccentLevels: [3, 1, 1, 2, 1, 1, 2, 1, 1, 2, 1, 1]
    },
    {
      input: '12/16',
      numerator: 12,
      denominator: 16,
      meterType: 'compound',
      defaultGrouping: [3, 3, 3, 3],
      groupingPresets: [[3, 3, 3, 3]],
      defaultAccentLevels: [3, 1, 1, 2, 1, 1, 2, 1, 1, 2, 1, 1]
    },
    {
      input: '15/8',
      numerator: 15,
      denominator: 8,
      meterType: 'compound',
      defaultGrouping: [3, 3, 3, 3, 3],
      groupingPresets: [[3, 3, 3, 3, 3]],
      defaultAccentLevels: [3, 1, 1, 2, 1, 1, 2, 1, 1, 2, 1, 1, 2, 1, 1]
    },
    {
      input: '5/8',
      numerator: 5,
      denominator: 8,
      meterType: 'odd',
      defaultGrouping: [3, 2],
      groupingPresets: [
        [3, 2],
        [2, 3]
      ],
      defaultAccentLevels: [3, 1, 1, 2, 1]
    },
    {
      input: '5/16',
      numerator: 5,
      denominator: 16,
      meterType: 'odd',
      defaultGrouping: [3, 2],
      groupingPresets: [
        [3, 2],
        [2, 3]
      ],
      defaultAccentLevels: [3, 1, 1, 2, 1]
    },
    {
      input: '7/8',
      numerator: 7,
      denominator: 8,
      meterType: 'odd',
      defaultGrouping: [2, 2, 3],
      groupingPresets: [
        [2, 2, 3],
        [3, 2, 2],
        [2, 3, 2]
      ],
      defaultAccentLevels: [3, 1, 2, 1, 2, 1, 1]
    },
    {
      input: '7/16',
      numerator: 7,
      denominator: 16,
      meterType: 'odd',
      defaultGrouping: [2, 2, 3],
      groupingPresets: [
        [2, 2, 3],
        [3, 2, 2],
        [2, 3, 2]
      ],
      defaultAccentLevels: [3, 1, 2, 1, 2, 1, 1]
    },
    {
      input: '11/8',
      numerator: 11,
      denominator: 8,
      meterType: 'odd',
      defaultGrouping: [3, 3, 3, 2],
      groupingPresets: [
        [3, 3, 3, 2],
        [2, 3, 3, 3]
      ],
      defaultAccentLevels: [3, 1, 1, 2, 1, 1, 2, 1, 1, 2, 1]
    },
    {
      input: '1/4',
      numerator: 1,
      denominator: 4,
      meterType: 'simple',
      defaultGrouping: [1],
      groupingPresets: [[1]],
      defaultAccentLevels: [3]
    },
    {
      input: '13/8',
      numerator: 13,
      denominator: 8,
      meterType: 'odd',
      defaultGrouping: [13],
      groupingPresets: [[13]],
      defaultAccentLevels: [3, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1]
    }
  ])('should parse $input accurately', (expected) => {
    const parsed = parseTimeSignature(expected.input);
    expect(parsed).toEqual({
      timeSignature: expected.input,
      numerator: expected.numerator,
      denominator: expected.denominator,
      meterType: expected.meterType,
      defaultGrouping: expected.defaultGrouping,
      groupingPresets: expected.groupingPresets,
      defaultAccentLevels: expected.defaultAccentLevels
    });
    expect(tryParseTimeSignature(expected.input)).toEqual(parsed);
  });

  it('should fall back to 4/4 in parseTimeSignature and return null in tryParseTimeSignature for invalid values', () => {
    const invalidInputs = ['', '4/3', '0/4', '17/4', '4/0', '4/32', '04/4', ' 4/4', 'abc'];
    const fallback = parseTimeSignature('4/4');

    for (const input of invalidInputs) {
      expect(tryParseTimeSignature(input)).toBeNull();
      expect(parseTimeSignature(input)).toEqual(fallback);
    }

    expect(tryParseTimeSignature(null)).toBeNull();
    expect(tryParseTimeSignature(44)).toBeNull();
  });

  it('should return fresh array copies on every call', () => {
    const first = parseTimeSignature('4/4');
    first.defaultGrouping.push(99);
    first.defaultAccentLevels[0] = 0;
    first.groupingPresets[0].push(99);

    const second = parseTimeSignature('4/4');
    expect(second.defaultGrouping).toEqual([2, 2]);
    expect(second.defaultAccentLevels).toEqual([3, 1, 2, 1]);
    expect(second.groupingPresets).toEqual([[2, 2], [4]]);
  });
});

describe('timing math', () => {
  it.each<[MeterType, MetronomePulseMode, 'beat' | 'dotted']>([
    ['simple', 'auto', 'beat'],
    ['simple', 'beat', 'beat'],
    ['simple', 'dotted', 'beat'],
    ['odd', 'auto', 'beat'],
    ['odd', 'beat', 'beat'],
    ['odd', 'dotted', 'beat'],
    ['compound', 'auto', 'dotted'],
    ['compound', 'dotted', 'dotted'],
    ['compound', 'beat', 'beat']
  ])('resolveBpmUnit(%s, %s) === %s', (meterType, pulseMode, expected) => {
    expect(resolveBpmUnit(meterType, pulseMode)).toBe(expected);
  });

  it('should compute seconds per beat slot accurately for simple, cut-time, compound, and odd meters', () => {
    // 4/4 at 120 BPM => 0.5s per quarter note
    expect(getSecondsPerBeatSlot(120, 'simple', 'auto')).toBeCloseTo(0.5, 10);
    // 2/2 at 120 BPM => 0.5s per half note (cut time)
    expect(getSecondsPerBeatSlot(120, 'simple', 'beat')).toBeCloseTo(0.5, 10);
    // 6/8 at 60 BPM (dotted quarter = 60) => 1/3s per eighth note slot (3 eighths = 1.0s)
    expect(getSecondsPerBeatSlot(60, 'compound', 'auto')).toBeCloseTo(1 / 3, 10);
    // 6/8 slow ballad at 42 BPM (dotted quarter = 42)
    expect(getSecondsPerBeatSlot(42, 'compound', 'auto')).toBeCloseTo(60 / 126, 10);
    // 6/8 in beat mode at 180 BPM (eighth note = 180) => 1/3s per eighth note slot
    expect(getSecondsPerBeatSlot(180, 'compound', 'beat')).toBeCloseTo(1 / 3, 10);
    // 7/8 at 150 BPM => 0.4s per eighth note slot
    expect(getSecondsPerBeatSlot(150, 'odd', 'auto')).toBeCloseTo(0.4, 10);
  });

  it('should divide beat slot duration evenly by subdivision', () => {
    const subdivisions: MetronomeSubdivision[] = [1, 2, 3, 4];
    for (const sub of subdivisions) {
      expect(getSecondsPerTick(120, 'simple', 'auto', sub)).toBeCloseTo(0.5 / sub, 10);
      expect(getSecondsPerTick(60, 'compound', 'auto', sub)).toBeCloseTo(1 / (3 * sub), 10);
    }
  });
});

describe('legacy beatAccents migration', () => {
  it('deriveLegacyBeatAccents should return indices with accent level >= 2', () => {
    expect(deriveLegacyBeatAccents([3, 1, 2, 1])).toEqual([0, 2]);
    expect(deriveLegacyBeatAccents([3, 1, 1, 2, 1, 1])).toEqual([0, 3]);
    expect(deriveLegacyBeatAccents([3, 0, 0, 2, 0, 0])).toEqual([0, 3]);
    expect(deriveLegacyBeatAccents([0, 1, 1, 1])).toEqual([]);
    expect(deriveLegacyBeatAccents([2, 3])).toEqual([0, 1]);
  });

  it('migrateBeatAccentsToLevels should upgrade undefined or default [0] to musical defaults', () => {
    expect(migrateBeatAccentsToLevels(undefined, '4/4')).toEqual([3, 1, 2, 1]);
    expect(migrateBeatAccentsToLevels([0], '4/4')).toEqual([3, 1, 2, 1]);
    expect(migrateBeatAccentsToLevels([0], '6/8')).toEqual([3, 1, 1, 2, 1, 1]);
    expect(migrateBeatAccentsToLevels([0], '7/8')).toEqual([3, 1, 2, 1, 2, 1, 1]);
  });

  it('migrateBeatAccentsToLevels should preserve custom legacy accent patterns', () => {
    expect(migrateBeatAccentsToLevels([], '4/4')).toEqual([1, 1, 1, 1]);
    expect(migrateBeatAccentsToLevels([0, 2], '4/4')).toEqual([3, 1, 2, 1]);
    expect(migrateBeatAccentsToLevels([0, 1, 3], '4/4')).toEqual([3, 2, 1, 2]);
    // When beat 0 is not accented, the first accented index gets primary (3)
    expect(migrateBeatAccentsToLevels([1, 3], '4/4')).toEqual([1, 3, 1, 2]);
    expect(migrateBeatAccentsToLevels([3, 1], '4/4')).toEqual([1, 3, 1, 2]);
    expect(migrateBeatAccentsToLevels([2], '4/4')).toEqual([1, 1, 3, 1]);
  });

  it('migrateBeatAccentsToLevels should ignore stale out-of-range indices', () => {
    expect(migrateBeatAccentsToLevels([0, 5], '3/4')).toEqual([3, 1, 1]);
    expect(migrateBeatAccentsToLevels([5, 6], '4/4')).toEqual([1, 1, 1, 1]);
  });

  it('resolveBeatAccentLevels should prefer valid beatAccentLevels matching meter numerator', () => {
    expect(resolveBeatAccentLevels([3, 0, 2, 0], [0], '4/4')).toEqual([3, 0, 2, 0]);
    // Wrong length falls back to migration
    expect(resolveBeatAccentLevels([3, 1, 1], [0], '4/4')).toEqual([3, 1, 2, 1]);
    // Invalid values fall back to migration
    expect(resolveBeatAccentLevels([3, 4, 1, 1], [1, 3], '4/4')).toEqual([1, 3, 1, 2]);
    expect(resolveBeatAccentLevels(undefined, [0], '6/8')).toEqual([3, 1, 1, 2, 1, 1]);
  });

  it('resolveMetronomeGrouping should prefer valid grouping or fall back to meter default', () => {
    expect(resolveMetronomeGrouping([3, 2, 2], '7/8')).toEqual([3, 2, 2]);
    expect(resolveMetronomeGrouping([3, 3], '7/8')).toEqual([2, 2, 3]);
    expect(resolveMetronomeGrouping(undefined, '6/8')).toEqual([3, 3]);
  });
});

describe('metronome validators', () => {
  describe('isValidTimeSignature', () => {
    it.each(['1/2', '2/2', '2/4', '3/4', '4/4', '5/4', '6/8', '7/8', '9/8', '12/8', '16/16'])(
      'should accept valid time signature: %s',
      (ts) => {
        expect(isValidTimeSignature(ts)).toBe(true);
      }
    );

    it.each([
      '',
      ' ',
      ' 4/4',
      '4/4 ',
      '0/4',
      '-4/4',
      '17/4',
      '04/4',
      '4/04',
      '4/1',
      '4/3',
      '4/6',
      '4/7',
      '4/32',
      '4',
      '4/4/4',
      'a/b',
      null,
      undefined,
      44,
      {}
    ])('should reject invalid time signature: %j', (value) => {
      expect(isValidTimeSignature(value)).toBe(false);
    });
  });

  describe('isValidBeatAccentLevels', () => {
    it('should accept valid arrays with and without expectedLength', () => {
      expect(isValidBeatAccentLevels([3])).toBe(true);
      expect(isValidBeatAccentLevels([3, 1, 2, 1])).toBe(true);
      expect(isValidBeatAccentLevels([0, 1, 2, 3], 4)).toBe(true);
      expect(isValidBeatAccentLevels(Array(16).fill(1))).toBe(true);
      expect(isValidBeatAccentLevels(Array(16).fill(1), 16)).toBe(true);
    });

    it('should reject invalid lengths, out-of-range levels, and non-arrays', () => {
      expect(isValidBeatAccentLevels([])).toBe(false);
      expect(isValidBeatAccentLevels(Array(17).fill(1))).toBe(false);
      expect(isValidBeatAccentLevels([3, 1, 2, 1], 3)).toBe(false);
      expect(isValidBeatAccentLevels([3, 1, 2, 1], 0)).toBe(false);
      expect(isValidBeatAccentLevels([3, 1, 2, 1], 17)).toBe(false);
      expect(isValidBeatAccentLevels([3, 1, 2, 1], 4.5)).toBe(false);
      expect(isValidBeatAccentLevels([-1, 1, 1, 1])).toBe(false);
      expect(isValidBeatAccentLevels([4, 1, 1, 1])).toBe(false);
      expect(isValidBeatAccentLevels([1.5, 1, 1, 1])).toBe(false);
      expect(isValidBeatAccentLevels([NaN, 1])).toBe(false);
      expect(isValidBeatAccentLevels(['3', '1'])).toBe(false);
      expect(isValidBeatAccentLevels(null)).toBe(false);
      expect(isValidBeatAccentLevels('3121')).toBe(false);
    });
  });

  describe('isValidGrouping', () => {
    it('should accept positive integer arrays summing to numerator', () => {
      expect(isValidGrouping([4], 4)).toBe(true);
      expect(isValidGrouping([2, 2], 4)).toBe(true);
      expect(isValidGrouping([3, 3], 6)).toBe(true);
      expect(isValidGrouping([2, 2, 3], 7)).toBe(true);
      expect(isValidGrouping([3, 2, 2], 7)).toBe(true);
      expect(isValidGrouping([1], 1)).toBe(true);
    });

    it('should reject invalid groupings and invalid numerators', () => {
      expect(isValidGrouping([], 4)).toBe(false);
      expect(isValidGrouping([2, 3], 4)).toBe(false);
      expect(isValidGrouping([0, 4], 4)).toBe(false);
      expect(isValidGrouping([-1, 5], 4)).toBe(false);
      expect(isValidGrouping([2.5, 1.5], 4)).toBe(false);
      expect(isValidGrouping([NaN], 4)).toBe(false);
      expect(isValidGrouping(['2', '2'], 4)).toBe(false);
      expect(isValidGrouping(null, 4)).toBe(false);
      expect(isValidGrouping([2, 2], 0)).toBe(false);
      expect(isValidGrouping([17], 17)).toBe(false);
      expect(isValidGrouping([2, 2], 4.5)).toBe(false);
    });
  });

  describe('isValidSubdivision', () => {
    it.each([1, 2, 3, 4])('should accept subdivision %d', (sub) => {
      expect(isValidSubdivision(sub)).toBe(true);
    });

    it.each([0, -1, 5, 1.5, NaN, Infinity, '2', null, undefined, {}])(
      'should reject invalid subdivision: %j',
      (value) => {
        expect(isValidSubdivision(value)).toBe(false);
      }
    );
  });

  describe('isValidPulseMode', () => {
    it.each(['auto', 'beat', 'dotted'])('should accept pulse mode %s', (mode) => {
      expect(isValidPulseMode(mode)).toBe(true);
    });

    it.each(['', 'AUTO', 'compound', 'quarter', null, undefined, 1, {}])(
      'should reject invalid pulse mode: %j',
      (value) => {
        expect(isValidPulseMode(value)).toBe(false);
      }
    );
  });

  describe('isValidMetronomeVolume', () => {
    it.each([0, 0.25, 0.5, 1])('should accept valid metronome volume %d', (vol) => {
      expect(isValidMetronomeVolume(vol)).toBe(true);
    });

    it.each([-0.01, 1.01, 2, NaN, Infinity, -Infinity, '0.5', null, undefined])(
      'should reject invalid metronome volume: %j',
      (value) => {
        expect(isValidMetronomeVolume(value)).toBe(false);
      }
    );
  });
});
