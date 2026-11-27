import type {
  AudioConfig,
  Callout,
  CameraCue,
  CaptionChunk,
  ShortPlan,
  ShortsConfig,
  SfxCue,
  SpeechInterval,
  TimelineSegment,
  WordTiming,
} from '../../src/shared/index.js';
import { generateSfxCues, type AvailableSfxMap } from './sfx-director.js';

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

interface HighlightWindow {
  startSec: number;
  endSec: number;
  score: number;
  energyScore: number;
  hookScore: number;
  cadenceScore: number;
  openingHookScore: number;
  hookText: string;
}

function sliceSegmentsToWindow(
  segments: TimelineSegment[],
  windowStartSec: number,
  windowEndSec: number,
): TimelineSegment[] {
  const sliced: TimelineSegment[] = [];
  let cursor = 0;

  for (const seg of segments) {
    if (seg.outputEndSec <= windowStartSec || seg.outputStartSec >= windowEndSec) {
      continue;
    }

    const clippedOutStart = Math.max(seg.outputStartSec, windowStartSec);
    const clippedOutEnd = Math.min(seg.outputEndSec, windowEndSec);
    const durationSec = round3(clippedOutEnd - clippedOutStart);
    if (durationSec < 0.08) continue;

    const offsetIntoSeg = clippedOutStart - seg.outputStartSec;
    const sourceStartSec = round3(seg.sourceStartSec + offsetIntoSeg);
    const sourceEndSec = round3(sourceStartSec + durationSec);

    const outputStartSec = round3(cursor);
    const outputEndSec = round3(cursor + durationSec);
    cursor = outputEndSec;

    sliced.push({
      ...seg,
      id: `short-seg-${String(sliced.length + 1).padStart(3, '0')}`,
      sourceStartSec,
      sourceEndSec,
      outputStartSec,
      outputEndSec,
      durationSec,
      jCutSec: sliced.length === 0 ? 0 : Math.min(seg.jCutSec, durationSec * 0.2),
      lCutSec: Math.min(seg.lCutSec, durationSec * 0.2),
      transitionIn: sliced.length === 0 ? 'hard-cut' : seg.transitionIn,
    });
  }

  return sliced;
}

function retimeCameraCues(
  cues: CameraCue[],
  windowStartSec: number,
  windowEndSec: number,
): CameraCue[] {
  const result: CameraCue[] = [];
  for (const cue of cues) {
    if (cue.endSec <= windowStartSec || cue.startSec >= windowEndSec) continue;
    const startSec = round3(Math.max(0, cue.startSec - windowStartSec));
    const endSec = round3(Math.min(windowEndSec - windowStartSec, cue.endSec - windowStartSec));
    if (endSec - startSec < 0.8) continue;
    result.push({
      ...cue,
      id: `short-cam-${String(result.length + 1).padStart(3, '0')}`,
      startSec,
      endSec,
    });
  }
  return result;
}

function retimeCaptionChunks(
  chunks: CaptionChunk[],
  windowStartSec: number,
  windowEndSec: number,
): CaptionChunk[] {
  const result: CaptionChunk[] = [];
  for (const chunk of chunks) {
    if (chunk.endSec <= windowStartSec || chunk.startSec >= windowEndSec) continue;
    const words = chunk.words
      .filter((w) => w.endSec > windowStartSec && w.startSec < windowEndSec)
      .map((w) => ({
        ...w,
        startSec: round3(Math.max(0, w.startSec - windowStartSec)),
        endSec: round3(Math.min(windowEndSec - windowStartSec, w.endSec - windowStartSec)),
      }))
      .filter((w) => w.endSec > w.startSec);

    if (words.length === 0) continue;

    result.push({
      id: `short-cap-${String(result.length + 1).padStart(4, '0')}`,
      startSec: words[0]!.startSec,
      endSec: words[words.length - 1]!.endSec,
      text: words.map((w) => w.word).join(' '),
      words,
    });
  }
  return result;
}

function retimeSpeechIntervals(
  intervals: SpeechInterval[],
  windowStartSec: number,
  windowEndSec: number,
): SpeechInterval[] {
  const result: SpeechInterval[] = [];
  for (const interval of intervals) {
    if (interval.endSec <= windowStartSec || interval.startSec >= windowEndSec) continue;
    const startSec = round3(Math.max(0, interval.startSec - windowStartSec));
    const endSec = round3(Math.min(windowEndSec - windowStartSec, interval.endSec - windowStartSec));
    if (endSec > startSec) {
      result.push({ startSec, endSec });
    }
  }
  return result;
}

function buildHookHeadline(words: WordTiming[], fallbackTitle: string): string {
  const firstWords = words.slice(0, 7).map((w) => w.word);
  if (firstWords.length >= 2) {
    const phrase = firstWords.join(' ').replace(/[,:;]+$/, '');
    return phrase.length > 42 ? `${phrase.slice(0, 39)}...` : phrase;
  }
  return fallbackTitle;
}

/**
 * Identifies the highest-retention 30-58s vertical Shorts from the edited timeline.
 * Scores candidate windows by:
 * 1. Opening hook impact in the first 3 seconds (highest weight for retention)
 * 2. Vocal energy density & emotional peaks
 * 3. Hook keyword hits
 * 4. Speech cadence dynamism (words/sec)
 */
export function extractShortHighlights(params: {
  projectTitle: string;
  segments: TimelineSegment[];
  cameraCues: CameraCue[];
  captionChunks: CaptionChunk[];
  words: WordTiming[];
  speechIntervals: SpeechInterval[];
  medianEnergyDb: number;
  availableSfx: AvailableSfxMap;
  shortsConfig: ShortsConfig;
  audioConfig: AudioConfig;
}): ShortPlan[] {
  const {
    projectTitle,
    segments,
    cameraCues,
    captionChunks,
    words,
    speechIntervals,
    medianEnergyDb,
    availableSfx,
    shortsConfig,
    audioConfig,
  } = params;

  const totalDurationSec = segments[segments.length - 1]?.outputEndSec ?? 0;
  if (totalDurationSec <= 1) return [];

  const normalizedHooks = shortsConfig.hookKeywords.map(normalizeText);
  const candidates: HighlightWindow[] = [];

  // If the whole edited video is shorter than minDurationSec, wrap the entire edited video as a single Short
  if (totalDurationSec <= shortsConfig.minDurationSec + 2) {
    const windowEnd = Math.min(totalDurationSec, shortsConfig.maxDurationSec);
    candidates.push({
      startSec: 0,
      endSec: round3(windowEnd),
      score: 85,
      energyScore: 80,
      hookScore: 80,
      cadenceScore: 85,
      openingHookScore: 90,
      hookText: buildHookHeadline(words, projectTitle),
    });
  } else {
    const candidateDurations = Array.from(
      new Set([
        Math.min(shortsConfig.maxDurationSec, Math.max(shortsConfig.minDurationSec, 38)),
        Math.min(shortsConfig.maxDurationSec, Math.max(shortsConfig.minDurationSec, 48)),
        Math.min(shortsConfig.maxDurationSec, shortsConfig.minDurationSec),
      ]),
    );

    const stepSec = 4;

    for (const targetDur of candidateDurations) {
      if (targetDur > totalDurationSec) continue;

      for (let start = 0; start + targetDur <= totalDurationSec + 0.5; start += stepSec) {
        // Snap window start to nearby segment start or caption chunk start for cleaner openings
        const snapSeg = segments.find((s) => Math.abs(s.outputStartSec - start) <= 1.8);
        const alignedStart = round3(snapSeg ? snapSeg.outputStartSec : start);
        const alignedEnd = round3(Math.min(totalDurationSec, alignedStart + targetDur));
        const dur = alignedEnd - alignedStart;
        if (dur < Math.min(shortsConfig.minDurationSec, totalDurationSec)) continue;

        const windowSegs = segments.filter(
          (s) => s.outputEndSec > alignedStart && s.outputStartSec < alignedEnd,
        );
        const windowWords = words.filter(
          (w) => w.startSec >= alignedStart && w.endSec <= alignedEnd,
        );
        const openingWords = windowWords.filter((w) => w.startSec <= alignedStart + 3.0);

        // 1. Energy score (0-100)
        const avgPeakDb =
          windowSegs.length > 0
            ? windowSegs.reduce((sum, s) => sum + s.peakEnergyDb, 0) / windowSegs.length
            : medianEnergyDb;
        const avgEnergyDb =
          windowSegs.length > 0
            ? windowSegs.reduce((sum, s) => sum + s.averageEnergyDb, 0) / windowSegs.length
            : medianEnergyDb;
        const energyScore = Math.min(
          100,
          Math.max(20, 50 + (avgEnergyDb - medianEnergyDb) * 5 + (avgPeakDb - medianEnergyDb) * 2.2),
        );

        // 2. Hook keyword score (0-100)
        const fullText = normalizeText(windowWords.map((w) => w.word).join(' '));
        const keywordHits = normalizedHooks.filter((kw) => kw.length > 0 && fullText.includes(kw)).length;
        const emphasisCount = windowWords.filter((w) => w.isEmphasis).length;
        const hookScore = Math.min(100, 30 + keywordHits * 18 + emphasisCount * 3);

        // 3. Cadence score (ideal 2.2 - 3.6 words/sec)
        const wps = windowWords.length / Math.max(1, dur);
        const cadenceScore =
          windowWords.length > 0
            ? Math.min(100, Math.max(25, 100 - Math.abs(wps - 2.8) * 25))
            : 60;

        // 4. Opening 3-second hook strength (crucial for Shorts retention!)
        const openingText = normalizeText(openingWords.map((w) => w.word).join(' '));
        const openingHookHit = normalizedHooks.some((kw) => kw.length > 0 && openingText.includes(kw));
        const openingEmphasis = openingWords.some((w) => w.isEmphasis);
        const openingSegPeak =
          windowSegs[0] ? windowSegs[0].peakEnergyDb - medianEnergyDb : 0;
        const openingCameraZoom = cameraCues.some(
          (c) => c.kind !== 'ken_burns' && c.startSec >= alignedStart && c.startSec <= alignedStart + 3.5,
        );
        const openingHookScore = Math.min(
          100,
          35 +
            (openingHookHit ? 28 : 0) +
            (openingEmphasis ? 16 : 0) +
            (openingCameraZoom ? 14 : 0) +
            Math.max(0, openingSegPeak * 2.5),
        );

        const totalScore = round3(
          openingHookScore * 0.35 +
            energyScore * 0.3 +
            hookScore * 0.2 +
            cadenceScore * 0.15,
        );

        candidates.push({
          startSec: alignedStart,
          endSec: alignedEnd,
          score: Math.min(100, Math.round(totalScore * 10) / 10),
          energyScore: Math.round(energyScore * 10) / 10,
          hookScore: Math.round(hookScore * 10) / 10,
          cadenceScore: Math.round(cadenceScore * 10) / 10,
          openingHookScore: Math.round(openingHookScore * 10) / 10,
          hookText: buildHookHeadline(openingWords.length > 0 ? openingWords : windowWords, projectTitle),
        });
      }
    }
  }

  candidates.sort((a, b) => b.score - a.score);

  const selectedWindows: HighlightWindow[] = [];
  for (const cand of candidates) {
    if (selectedWindows.length >= shortsConfig.count) break;
    // Prevent overlapping Shorts (allow at most 15% overlap)
    const overlaps = selectedWindows.some((existing) => {
      const overlapStart = Math.max(existing.startSec, cand.startSec);
      const overlapEnd = Math.min(existing.endSec, cand.endSec);
      const overlapDur = Math.max(0, overlapEnd - overlapStart);
      return overlapDur > (cand.endSec - cand.startSec) * 0.15;
    });
    if (overlaps) continue;
    selectedWindows.push(cand);
  }

  selectedWindows.sort((a, b) => a.startSec - b.startSec);

  return selectedWindows.map((win, index): ShortPlan => {
    const shortSegments = sliceSegmentsToWindow(segments, win.startSec, win.endSec);
    const shortDurationSec = round3(
      shortSegments[shortSegments.length - 1]?.outputEndSec ?? win.endSec - win.startSec,
    );
    const shortCameraCues = retimeCameraCues(cameraCues, win.startSec, win.endSec);
    const shortCaptionChunks = retimeCaptionChunks(captionChunks, win.startSec, win.endSec);
    const shortSpeechIntervals = retimeSpeechIntervals(speechIntervals, win.startSec, win.endSec);

    // Opening retention hook banner in the first 2.6 seconds
    const shortCallouts: Callout[] = [
      {
        id: `short-${index + 1}-hook`,
        startSec: 0.15,
        endSec: Math.min(2.8, Math.max(1.2, shortDurationSec * 0.25)),
        text: win.hookText,
        style: 'hook-banner',
        position: 'top-safe',
      },
    ];

    const shortSfxCues: SfxCue[] = generateSfxCues({
      segments: shortSegments,
      cameraCues: shortCameraCues,
      callouts: shortCallouts,
      availableSfx,
      config: {
        ...audioConfig,
        // Slightly tighter SFX cadence allowed in punchy Shorts, still restrained
        sfxCooldownSec: Math.max(3.5, audioConfig.sfxCooldownSec * 0.75),
      },
    });

    return {
      id: `short-${String(index + 1).padStart(2, '0')}`,
      title: `${projectTitle} — Highlight #${index + 1}`,
      hookText: win.hookText,
      score: win.score,
      scoreBreakdown: {
        energyScore: win.energyScore,
        hookScore: win.hookScore,
        cadenceScore: win.cadenceScore,
        openingHookScore: win.openingHookScore,
      },
      template: shortsConfig.template,
      captionStyle: shortsConfig.captionStyle,
      safeZoneProfile: shortsConfig.safeZoneProfile,
      durationSec: shortDurationSec,
      segments: shortSegments,
      cameraCues: shortCameraCues,
      sfxCues: shortSfxCues,
      callouts: shortCallouts,
      captionChunks: shortCaptionChunks,
      speechIntervals: shortSpeechIntervals,
    };
  });
}
