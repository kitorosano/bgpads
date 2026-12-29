import { MetronomeDenominator, MetronomeSubdivision, ResolvedBpmUnit } from '@bgpads/shared';

export const getPulseNoteGlyph = (
  denominator: MetronomeDenominator,
  resolvedUnit: ResolvedBpmUnit
): string => {
  if (resolvedUnit === 'dotted') {
    return denominator === 16 ? '♪.' : '♩.';
  }

  switch (denominator) {
    case 2:
      return '𝅗𝅥';
    case 4:
      return '♩';
    case 8:
      return '♪';
    case 16:
      return '♬';
  }
};

export const getSubdivisionGlyph = (
  denominator: MetronomeDenominator,
  subdivision: MetronomeSubdivision
): string => {
  switch (subdivision) {
    case 1:
      return getPulseNoteGlyph(denominator, 'beat');
    case 2:
      if (denominator === 8) return '♬';
      if (denominator === 16) return '2×';
      return '♪';
    case 3:
      return '3';
    case 4:
      if (denominator === 8 || denominator === 16) return '4×';
      return '♬';
  }
};

export const formatGroupingLabel = (grouping: readonly number[]): string => {
  return grouping.join('+');
};

export const areGroupingsEqual = (a: readonly number[], b: readonly number[]): boolean => {
  return a.length === b.length && a.every((value, index) => value === b[index]);
};

export const groupBeatIndices = (totalBeats: number, grouping: readonly number[]): number[][] => {
  const groups: number[][] = [];
  let cursor = 0;

  for (const groupSize of grouping) {
    if (!Number.isInteger(groupSize) || groupSize <= 0) continue;

    const indices: number[] = [];
    for (let i = 0; i < groupSize && cursor < totalBeats; i += 1) {
      indices.push(cursor);
      cursor += 1;
    }

    if (indices.length > 0) {
      groups.push(indices);
    }
  }

  if (cursor < totalBeats) {
    const remaining: number[] = [];
    while (cursor < totalBeats) {
      remaining.push(cursor);
      cursor += 1;
    }
    groups.push(remaining);
  }

  return groups;
};
