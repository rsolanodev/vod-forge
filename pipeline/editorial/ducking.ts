import type {
  SpeechInterval,
  TimelineSegment,
  WordTiming,
} from '../../src/shared/index.js';

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

/**
 * Computes clean speech activity intervals in output timeline coordinates
 * for <BackgroundMusicDucking />. Prefers word-level precision when available,
 * and falls back to kept speech segments otherwise.
 */
export function buildSpeechIntervals(
  segments: TimelineSegment[],
  words: WordTiming[],
  mergeGapSec = 0.65,
): SpeechInterval[] {
  const rawIntervals: SpeechInterval[] =
    words.length > 0
      ? words.map((w) => ({
          startSec: Math.max(0, round3(w.startSec - 0.12)),
          endSec: round3(w.endSec + 0.18),
        }))
      : segments.map((s) => ({
          startSec: s.outputStartSec,
          endSec: s.outputEndSec,
        }));

  if (rawIntervals.length === 0) return [];

  rawIntervals.sort((a, b) => a.startSec - b.startSec);
  const merged: SpeechInterval[] = [{ ...rawIntervals[0]! }];

  for (let i = 1; i < rawIntervals.length; i++) {
    const curr = rawIntervals[i]!;
    const prev = merged[merged.length - 1]!;
    if (curr.startSec - prev.endSec <= mergeGapSec) {
      prev.endSec = Math.max(prev.endSec, curr.endSec);
    } else {
      merged.push({ ...curr });
    }
  }

  return merged;
}
