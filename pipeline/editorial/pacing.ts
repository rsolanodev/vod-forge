import type { PacingConfig, TimelineSegment } from '../../src/shared/index.js';
import type { EnergySample, SilenceInterval } from '../audio-analyzer.js';

interface RawRange {
  startSec: number;
  endSec: number;
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function computeEnergyStatsForRange(
  energyTimeline: EnergySample[],
  startSec: number,
  endSec: number,
): { averageEnergyDb: number; peakEnergyDb: number } {
  const inRange = energyTimeline.filter((s) => s.timeSec >= startSec && s.timeSec <= endSec);
  if (inRange.length === 0) {
    return { averageEnergyDb: -26, peakEnergyDb: -18 };
  }
  const avg = inRange.reduce((acc, s) => acc + s.rmsDb, 0) / inRange.length;
  const peak = Math.max(...inRange.map((s) => s.peakDb));
  return {
    averageEnergyDb: Math.round(avg * 100) / 100,
    peakEnergyDb: Math.round(peak * 100) / 100,
  };
}

/**
 * Converts detected silences into kept non-silent segments with:
 * - Natural breathing margins (150-250ms padding before/after speech)
 * - Short-gap merging so natural cadence isn't chopped up
 * - Subtle J-cut and L-cut audio overlaps across cuts
 */
export function buildPacedTimeline(
  rawDurationSec: number,
  silences: SilenceInterval[],
  energyTimeline: EnergySample[],
  config: PacingConfig,
): TimelineSegment[] {
  const padBeforeSec = config.paddingBeforeMs / 1000;
  const padAfterSec = config.paddingAfterMs / 1000;
  const minGapSec = config.minGapToCutMs / 1000;

  // Step 1: Invert silences into candidate speech ranges
  const sortedSilences = [...silences].sort((a, b) => a.startSec - b.startSec);
  const rawKept: RawRange[] = [];
  let cursor = 0;

  for (const silence of sortedSilences) {
    const start = Math.max(0, silence.startSec);
    const end = Math.min(rawDurationSec, silence.endSec);
    if (start > cursor) {
      rawKept.push({ startSec: cursor, endSec: start });
    }
    cursor = Math.max(cursor, end);
  }
  if (cursor < rawDurationSec) {
    rawKept.push({ startSec: cursor, endSec: rawDurationSec });
  }

  // Fallback if entire track was classified as silent (e.g. very quiet recording)
  if (rawKept.length === 0) {
    rawKept.push({ startSec: 0, endSec: rawDurationSec });
  }

  // Step 2: Apply natural breathing padding
  const padded: RawRange[] = rawKept.map((range) => ({
    startSec: Math.max(0, range.startSec - padBeforeSec),
    endSec: Math.min(rawDurationSec, range.endSec + padAfterSec),
  }));

  // Step 3: Merge overlapping ranges or gaps smaller than minGapToCutMs
  const merged: RawRange[] = [];
  for (const range of padded) {
    const prev = merged[merged.length - 1];
    if (!prev) {
      merged.push({ ...range });
      continue;
    }
    if (range.startSec - prev.endSec <= minGapSec) {
      prev.endSec = Math.max(prev.endSec, range.endSec);
    } else {
      merged.push({ ...range });
    }
  }

  // Step 4: Drop ultra-short accidental noise blips unless it's the only segment
  const filtered =
    merged.length > 1
      ? merged.filter((r) => r.endSec - r.startSec >= config.minSegmentDurationSec)
      : merged;
  const finalRanges = filtered.length > 0 ? filtered : merged;

  // Step 5: Assemble output timeline with subtle J-cuts and L-cuts
  const segments: TimelineSegment[] = [];
  let outputCursor = 0;

  for (let i = 0; i < finalRanges.length; i++) {
    const range = finalRanges[i]!;
    const prevRange = i > 0 ? finalRanges[i - 1]! : undefined;
    const nextRange = i < finalRanges.length - 1 ? finalRanges[i + 1]! : undefined;

    const durationSec = round3(Math.max(0.1, range.endSec - range.startSec));
    const outputStartSec = round3(outputCursor);
    const outputEndSec = round3(outputCursor + durationSec);
    outputCursor = outputEndSec;

    const gapBefore = prevRange ? range.startSec - prevRange.endSec : 0;
    const gapAfter = nextRange ? nextRange.startSec - range.endSec : 0;

    // Only apply J-cut / L-cut when there is enough source material available outside the cut
    const maxJCut = Math.min(config.jCutMs / 1000, range.startSec, Math.max(0, gapBefore * 0.45), durationSec * 0.25);
    const maxLCut = Math.min(
      config.lCutMs / 1000,
      Math.max(0, rawDurationSec - range.endSec),
      Math.max(0, gapAfter * 0.45),
      durationSec * 0.25,
    );

    const jCutSec = i > 0 && maxJCut >= 0.04 ? round3(maxJCut) : 0;
    const lCutSec = nextRange && maxLCut >= 0.04 ? round3(maxLCut) : 0;

    let transitionIn: TimelineSegment['transitionIn'] = 'hard-cut';
    if (i > 0) {
      if (gapBefore >= 3.0) {
        transitionIn = 'crossfade';
      } else if (jCutSec > 0) {
        transitionIn = 'j-cut';
      } else if (prevRange && segments[i - 1] && segments[i - 1]!.lCutSec > 0) {
        transitionIn = 'l-cut';
      }
    }

    const stats = computeEnergyStatsForRange(energyTimeline, range.startSec, range.endSec);

    segments.push({
      id: `seg-${String(i + 1).padStart(3, '0')}`,
      sourceStartSec: round3(range.startSec),
      sourceEndSec: round3(range.endSec),
      outputStartSec,
      outputEndSec,
      durationSec,
      jCutSec,
      lCutSec,
      averageEnergyDb: stats.averageEnergyDb,
      peakEnergyDb: stats.peakEnergyDb,
      transitionIn,
      reason: stats.peakEnergyDb > -10 ? 'action-peak' : 'speech',
    });
  }

  return segments;
}

/**
 * Maps a raw source timestamp to the corresponding output timeline timestamp,
 * or returns null if that source moment was cut out during silence removal.
 */
export function mapSourceTimeToOutputTime(
  sourceTimeSec: number,
  segments: TimelineSegment[],
): number | null {
  for (const seg of segments) {
    if (sourceTimeSec >= seg.sourceStartSec && sourceTimeSec <= seg.sourceEndSec) {
      return round3(seg.outputStartSec + (sourceTimeSec - seg.sourceStartSec));
    }
  }
  return null;
}
