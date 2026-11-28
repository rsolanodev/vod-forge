import type {
  AudioConfig,
  Callout,
  CameraCue,
  CaptionChunk,
  CuratedShortBeat,
  NormalizedBoundingBox,
  ShortLayoutCue,
  ShortPlan,
  ShortsConfig,
  SfxCue,
  SpeechInterval,
  TimelineSegment,
  WordTiming,
} from '../../src/shared/index.js';
import { mapSourceTimeToOutputTime } from './pacing.js';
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

interface HighlightSlice {
  startSec: number;
  endSec: number;
  act: 'hook' | 'progression' | 'climax';
  reason: string;
  expandGameplay?: boolean;
  gameplayFocusBox?: NormalizedBoundingBox;
}

interface UtteranceUnit {
  startSec: number;
  endSec: number;
  durationSec: number;
  words: WordTiming[];
  text: string;
  normalizedText: string;
  energyDb: number;
  peakDb: number;
  hookScore: number;
  progressionScore: number;
  climaxScore: number;
  isVisualAction: boolean;
}

const VISUAL_ACTION_REGEX =
  /\b(mapa|ubicacion|codigo|clave|numero|puerta|bunker|tanque|mira|fijaos|aqui|dentro|entrada|cuba|pantalla|vean|trampilla|habitacion|desbloqueado|look|map|code|vault|bunker|tank|inside|door|here|unlocked)\b/i;

const CODE_OR_NUMBER_REGEX =
  /\b(\d{2,}|cero\s+uno|dos\s+nueve|01|03|17|29|75|codigo|clave|combinacion)\b/i;

const DIGIT_PAIR_REGEX = /\b\d+\b/g;

const INTRO_GREETING_REGEX =
  /\b(bienvenidos|hola a todos|que tal|suscrib|campanita|sponsors?|patrocin)\b/i;

const META_CHATTER_REGEX =
  /\b(reels?|rils?|tiktok|youtube\s+shorts?|instagram|haciendo\s+un\s+video|punto\s+del\s+video|repetir\s+el|gente\s+de\s+tiktok|en\s+directo|hacer\s+un\s+reel|como\s+hacen\s+los\s+videos)\b/i;

const TRANSITION_TRAVEL_REGEX =
  /\b(cuando llegue|nos vamos a ir|voy a hacer lo mismo|ahora os digo|vamos a la otra|otra ubicacion|de todas formas|un segundo|esperad un|me he perdido|me perdio)\b/i;

const CLIMAX_PAYOFF_REGEX =
  /\b(desbloqueado|abierta|conseguido|por fin|pasada|disfrutar|increible|brutal|locura|completamente|subimos|aqui esta|unlocked|finally|insane|amazing|got it)\b/i;

function extractTitleTokens(projectTitle: string): string[] {
  const stop = new Set([
    'para', 'como', 'todo', 'este', 'esta', 'esto', 'mas', 'con', 'del', 'los', 'las',
    'una', 'uno', 'the', 'and', 'for', 'with', 'from', 'how', 'demo', 'video',
  ]);
  return normalizeText(projectTitle)
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 4 && !stop.has(t));
}

function hasRepetitiveStutter(words: WordTiming[]): boolean {
  let run = 1;
  for (let i = 1; i < words.length; i++) {
    const prev = normalizeText(words[i - 1]!.word);
    const curr = normalizeText(words[i]!.word);
    if (curr.length > 0 && curr === prev) {
      run++;
      if (run >= 3) return true;
    } else {
      run = 1;
    }
  }
  return false;
}

/**
 * Groups mapped words into clean clause/sentence utterance units (2.4s - 7.5s)
 * snapped to natural punctuation, pauses, or clause starters so Short cuts
 * never clip mid-word and intros skip greetings cleanly.
 */
function buildUtteranceUnits(
  words: WordTiming[],
  segments: TimelineSegment[],
  medianEnergyDb: number,
  projectTitle: string,
  hookKeywords: string[],
  progressionKeywords: string[],
): UtteranceUnit[] {
  if (words.length === 0) return [];

  const titleTokens = extractTitleTokens(projectTitle);
  const normHooks = hookKeywords.map(normalizeText).filter(Boolean);
  const normProg = progressionKeywords.map(normalizeText).filter(Boolean);

  const units: UtteranceUnit[] = [];
  let buffer: WordTiming[] = [];

  const flush = () => {
    if (buffer.length === 0) return;

    // Trim leading intro greeting words if a hook clause starts right after them
    let trimmed = buffer;
    if (trimmed.length >= 6) {
      const premiseIdx = trimmed.findIndex((w, i) => {
        if (i === 0 || i > trimmed.length - 4) return false;
        const norm = normalizeText(w.word);
        const prev = normalizeText(trimmed[i - 1]!.word);
        return (
          (prev === 'que' && norm === 'vamos') ||
          (prev === 'hoy' && norm === 'vamos') ||
          titleTokens.includes(norm)
        );
      });
      if (premiseIdx > 0 && INTRO_GREETING_REGEX.test(normalizeText(trimmed.slice(0, premiseIdx).map((w) => w.word).join(' ')))) {
        trimmed = trimmed.slice(Math.max(0, premiseIdx - 1));
      }
    }

    const startSec = round3(Math.max(0, trimmed[0]!.startSec - 0.12));
    const endSec = round3(trimmed[trimmed.length - 1]!.endSec + 0.18);
    const durationSec = round3(endSec - startSec);
    if (durationSec < 1.2) {
      buffer = [];
      return;
    }

    const text = trimmed.map((w) => w.word).join(' ');
    const normalizedText = normalizeText(text);

    const overlappingSegs = segments.filter(
      (s) => s.outputEndSec > startSec && s.outputStartSec < endSec,
    );
    const energyDb =
      overlappingSegs.length > 0
        ? overlappingSegs.reduce((acc, s) => acc + s.averageEnergyDb, 0) / overlappingSegs.length
        : medianEnergyDb;
    const peakDb =
      overlappingSegs.length > 0
        ? Math.max(...overlappingSegs.map((s) => s.peakEnergyDb))
        : medianEnergyDb;

    const titleHits = titleTokens.filter((tk) => normalizedText.includes(tk)).length;
    const hookHits = normHooks.filter((kw) => normalizedText.includes(kw)).length;
    const progHits = normProg.filter((kw) => normalizedText.includes(kw)).length;
    const digitMatches = normalizedText.match(DIGIT_PAIR_REGEX) ?? [];
    const hasCodes = CODE_OR_NUMBER_REGEX.test(normalizedText) || digitMatches.length >= 2;
    const hasGreeting = INTRO_GREETING_REGEX.test(normalizedText);
    const hasMetaChatter = META_CHATTER_REGEX.test(normalizedText);
    const hasTravelFiller = TRANSITION_TRAVEL_REGEX.test(normalizedText);
    const hasClimaxCue = CLIMAX_PAYOFF_REGEX.test(normalizedText);
    const stutterPenalty = hasRepetitiveStutter(trimmed) ? 45 : 0;
    const emphasisCount = trimmed.filter((w) => w.isEmphasis).length;
    const wps = trimmed.length / Math.max(0.5, durationSec);
    const cadenceBonus = wps >= 1.8 && wps <= 4.4 ? 15 : 4;
    const energyDelta = Math.max(-5, energyDb - medianEnergyDb);
    const peakDelta = Math.max(-5, peakDb - medianEnergyDb);

    // Greeting only penalized if the unit doesn't actually deliver the title premise
    const greetingPenalty = hasGreeting && titleHits === 0 ? 32 : hasGreeting ? 8 : 0;
    const metaPenalty = hasMetaChatter ? 85 : 0;
    const travelPenalty = hasTravelFiller ? 38 : 0;

    const hookScore =
      28 +
      titleHits * 28 +
      hookHits * 18 +
      emphasisCount * 4 +
      energyDelta * 2.5 +
      cadenceBonus -
      greetingPenalty -
      metaPenalty -
      travelPenalty -
      stutterPenalty;

    const progressionScore =
      24 +
      titleHits * 14 +
      progHits * 18 +
      (hasCodes ? 34 : 0) +
      Math.min(20, digitMatches.length * 6) +
      emphasisCount * 3 +
      energyDelta * 2 +
      cadenceBonus -
      greetingPenalty -
      metaPenalty -
      travelPenalty -
      stutterPenalty;

    const climaxScore =
      22 +
      titleHits * 24 +
      (hasClimaxCue ? 34 : 0) +
      hookHits * 14 +
      progHits * 10 +
      emphasisCount * 5 +
      peakDelta * 3.5 +
      energyDelta * 3 -
      greetingPenalty -
      metaPenalty -
      travelPenalty -
      stutterPenalty;

    units.push({
      startSec,
      endSec,
      durationSec,
      words: trimmed,
      text,
      normalizedText,
      energyDb,
      peakDb,
      hookScore,
      progressionScore,
      climaxScore,
      isVisualAction: VISUAL_ACTION_REGEX.test(normalizedText) || hasCodes,
    });
    buffer = [];
  };

  for (let i = 0; i < words.length; i++) {
    const w = words[i]!;
    const prev = buffer[buffer.length - 1];
    const currentDur = prev ? w.endSec - buffer[0]!.startSec : 0;

    // Split on clear speech pause (> 0.55s)
    if (prev && w.startSec - prev.endSec > 0.55 && currentDur >= 2.0) {
      flush();
    }

    buffer.push(w);
    const updatedDur = w.endSec - buffer[0]!.startSec;
    const endsSentence = /[.!?]$/.test(w.word);

    if ((endsSentence && updatedDur >= 2.8) || updatedDur >= 6.8) {
      flush();
    }
  }
  flush();

  return units;
}

/**
 * Enforces organic zoom moderation inside Shorts so zooms only fire on genuine
 * reactions/peaks and never feel dizzying.
 */
function moderateShortCameraCues(cues: CameraCue[], minCooldownSec = 7.0, maxZooms = 5): CameraCue[] {
  const kenBurns = cues.filter((c) => c.kind === 'ken_burns');
  const zooms = cues
    .filter((c) => c.kind !== 'ken_burns')
    .sort((a, b) => b.intensity - a.intensity);

  const accepted: CameraCue[] = [];
  for (const cue of zooms) {
    if (accepted.length >= maxZooms) break;
    // Skip zooms during the opening 2.5s while the hook banner is entering
    if (cue.startSec < 2.2) continue;
    const tooClose = accepted.some(
      (ex) =>
        cue.startSec < ex.endSec + minCooldownSec &&
        cue.endSec + minCooldownSec > ex.startSec,
    );
    if (tooClose) continue;
    accepted.push(cue);
  }

  // Only keep Ken Burns cues that don't collide with accepted zooms
  const cleanKb = kenBurns.filter(
    (kb) =>
      !accepted.some(
        (z) => kb.startSec < z.endSec + 1.0 && kb.endSec + 1.0 > z.startSec,
      ),
  );

  return [...accepted, ...cleanKb]
    .sort((a, b) => a.startSec - b.startSec)
    .map((c, idx) => ({
      ...c,
      id: `short-cam-${String(idx + 1).padStart(3, '0')}`,
    }));
}

/**
 * Stitches one or more chronological slices from the edited timeline into a single
 * cohesive Short timeline (re-indexed to start at 0s) with matched captions, moderated
 * camera cues, speech intervals, dynamic layout transitions, and restrained SFX.
 */
function assembleShortFromSlices(params: {
  shortIndex: number;
  projectTitle: string;
  hookText: string;
  slices: HighlightSlice[];
  score: number;
  scoreBreakdown: ShortPlan['scoreBreakdown'];
  allSegments: TimelineSegment[];
  allCameraCues: CameraCue[];
  allCaptionChunks: CaptionChunk[];
  allSpeechIntervals: SpeechInterval[];
  availableSfx: AvailableSfxMap;
  shortsConfig: ShortsConfig;
  audioConfig: AudioConfig;
}): ShortPlan {
  const {
    shortIndex,
    projectTitle,
    hookText,
    slices,
    score,
    scoreBreakdown,
    allSegments,
    allCameraCues,
    allCaptionChunks,
    allSpeechIntervals,
    availableSfx,
    shortsConfig,
    audioConfig,
  } = params;

  const shortSegments: TimelineSegment[] = [];
  const rawShortCameraCues: CameraCue[] = [];
  const shortLayoutCues: ShortLayoutCue[] = [];
  const shortCaptionChunks: CaptionChunk[] = [];
  const shortSpeechIntervals: SpeechInterval[] = [];

  let cursor = 0;

  for (let sliceIdx = 0; sliceIdx < slices.length; sliceIdx++) {
    const slice = slices[sliceIdx]!;
    const sliceOutputStart = round3(cursor);
    let sliceProducedDuration = 0;

    for (const seg of allSegments) {
      if (seg.outputEndSec <= slice.startSec || seg.outputStartSec >= slice.endSec) {
        continue;
      }

      const clippedOutStart = Math.max(seg.outputStartSec, slice.startSec);
      const clippedOutEnd = Math.min(seg.outputEndSec, slice.endSec);
      const durationSec = round3(clippedOutEnd - clippedOutStart);
      if (durationSec < 0.08) continue;

      const offsetIntoSeg = clippedOutStart - seg.outputStartSec;
      const sourceStartSec = round3(seg.sourceStartSec + offsetIntoSeg);
      const sourceEndSec = round3(sourceStartSec + durationSec);

      const outputStartSec = round3(cursor);
      const outputEndSec = round3(cursor + durationSec);
      cursor = outputEndSec;
      sliceProducedDuration = round3(sliceProducedDuration + durationSec);

      shortSegments.push({
        ...seg,
        id: `short-seg-${String(shortSegments.length + 1).padStart(3, '0')}`,
        sourceStartSec,
        sourceEndSec,
        outputStartSec,
        outputEndSec,
        durationSec,
        jCutSec: shortSegments.length === 0 ? 0 : Math.min(seg.jCutSec, durationSec * 0.18),
        lCutSec: Math.min(seg.lCutSec, durationSec * 0.18),
        transitionIn: shortSegments.length === 0 ? 'hard-cut' : seg.transitionIn,
        reason: slice.act,
        gameplayFocusBox: slice.gameplayFocusBox ?? seg.gameplayFocusBox,
      });
    }

    if (sliceProducedDuration < 0.1) continue;
    const sliceOutputEnd = round3(sliceOutputStart + sliceProducedDuration);

    for (const cue of allCameraCues) {
      if (cue.endSec <= slice.startSec || cue.startSec >= slice.endSec) continue;
      const relStart = Math.max(0, cue.startSec - slice.startSec);
      const relEnd = Math.min(sliceProducedDuration, cue.endSec - slice.startSec);
      if (relEnd - relStart < 0.8) continue;
      rawShortCameraCues.push({
        ...cue,
        id: `short-cam-${String(rawShortCameraCues.length + 1).padStart(3, '0')}`,
        startSec: round3(sliceOutputStart + relStart),
        endSec: round3(sliceOutputStart + relEnd),
      });
    }

    if (
      shortsConfig.enableDynamicLayout &&
      slice.expandGameplay &&
      slice.act !== 'hook' &&
      sliceProducedDuration >= 3.2
    ) {
      const prevLayout = shortLayoutCues[shortLayoutCues.length - 1];
      if (!prevLayout || sliceOutputStart - prevLayout.endSec >= 6.5) {
        shortLayoutCues.push({
          id: `layout-${String(shortLayoutCues.length + 1).padStart(3, '0')}`,
          startSec: round3(sliceOutputStart + 0.35),
          endSec: round3(
            Math.min(
              sliceOutputEnd - 0.25,
              sliceOutputStart + Math.min(6.0, sliceProducedDuration - 0.5),
            ),
          ),
          mode: 'gameplay-expanded',
          reason: `Visual focus during ${slice.act}: ${slice.reason}`,
        });
      }
    }

    for (const chunk of allCaptionChunks) {
      if (chunk.endSec <= slice.startSec || chunk.startSec >= slice.endSec) continue;
      const retimedWords = chunk.words
        .filter((w) => w.endSec > slice.startSec && w.startSec < slice.endSec)
        .map((w) => ({
          ...w,
          startSec: round3(sliceOutputStart + Math.max(0, w.startSec - slice.startSec)),
          endSec: round3(
            sliceOutputStart + Math.min(sliceProducedDuration, w.endSec - slice.startSec),
          ),
        }))
        .filter((w) => w.endSec > w.startSec + 0.02);

      if (retimedWords.length === 0) continue;

      shortCaptionChunks.push({
        id: `short-cap-${String(shortCaptionChunks.length + 1).padStart(4, '0')}`,
        startSec: retimedWords[0]!.startSec,
        endSec: retimedWords[retimedWords.length - 1]!.endSec,
        text: retimedWords.map((w) => w.word).join(' '),
        words: retimedWords,
      });
    }

    for (const interval of allSpeechIntervals) {
      if (interval.endSec <= slice.startSec || interval.startSec >= slice.endSec) continue;
      const startSec = round3(sliceOutputStart + Math.max(0, interval.startSec - slice.startSec));
      const endSec = round3(
        sliceOutputStart + Math.min(sliceProducedDuration, interval.endSec - slice.startSec),
      );
      if (endSec > startSec) {
        shortSpeechIntervals.push({ startSec, endSec });
      }
    }
  }

  const shortDurationSec = round3(
    shortSegments[shortSegments.length - 1]?.outputEndSec ?? cursor,
  );
  const shortCameraCues = moderateShortCameraCues(rawShortCameraCues, 7.0, 4);

  const shortCallouts: Callout[] = [
    {
      id: `short-${shortIndex + 1}-hook`,
      startSec: 0.15,
      endSec: Math.min(3.8, Math.max(1.8, shortDurationSec * 0.25)),
      text: shortsConfig.hookHeadlineOverride ?? hookText,
      style: 'hook-banner',
      position: 'top-safe',
    },
  ];

  const baseSfx = generateSfxCues({
    segments: shortSegments,
    cameraCues: shortCameraCues,
    callouts: shortCallouts,
    availableSfx,
    config: {
      ...audioConfig,
      sfxCooldownSec: Math.max(5.5, audioConfig.sfxCooldownSec),
      maxSfxPerMinute: Math.min(5, audioConfig.maxSfxPerMinute),
    },
  });

  const shortSfxCues: SfxCue[] = baseSfx.map((cue, idx) => {
    if (idx === 0 && cue.timeSec <= 0.35 && availableSfx.impact) {
      return {
        ...cue,
        type: 'impact',
        src: availableSfx.impact,
        volume: 0.36,
        reason: 'Opening hook banner impact (0-4s)',
      };
    }
    return cue;
  });

  return {
    id: `short-${String(shortIndex + 1).padStart(2, '0')}`,
    title: `${projectTitle} — Highlight #${shortIndex + 1}`,
    hookText: shortsConfig.hookHeadlineOverride ?? hookText,
    score,
    scoreBreakdown,
    template: shortsConfig.template,
    captionStyle: shortsConfig.captionStyle,
    safeZoneProfile: shortsConfig.safeZoneProfile,
    durationSec: shortDurationSec,
    segments: shortSegments,
    cameraCues: shortCameraCues,
    layoutCues: shortLayoutCues,
    sfxCues: shortSfxCues,
    callouts: shortCallouts,
    captionChunks: shortCaptionChunks,
    speechIntervals: shortSpeechIntervals,
  };
}

function buildHookHeadline(words: WordTiming[], fallbackTitle: string): string {
  const firstWords = words.slice(0, 8).map((w) => w.word);
  if (firstWords.length >= 2) {
    const phrase = firstWords.join(' ').replace(/[,:;]+$/, '');
    return phrase.length > 48 ? `${phrase.slice(0, 45)}...` : phrase;
  }
  return fallbackTitle;
}

/**
 * Builds a 3-Act Narrative Arc Short (45-58s target) across a long video:
 * 1. Act 1 — Opening Hook (0-4.5s): strongest intro premise stating the video's promise.
 * 2. Act 2 — Progression Beats (chronological): highest information-density beats
 *    across middle chapters (locations, codes, clues, discoveries), skipping dead travel.
 * 3. Act 3 — Climax / Reveal Payoff: strongest closing reveal/payoff from the final act.
 */
function buildNarrativeArcShort(params: {
  shortIndex: number;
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
  excludeRanges: Array<{ startSec: number; endSec: number }>;
}): ShortPlan | null {
  const {
    shortIndex,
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
    excludeRanges,
  } = params;

  const totalDurationSec = segments[segments.length - 1]?.outputEndSec ?? 0;
  const units = buildUtteranceUnits(
    words,
    segments,
    medianEnergyDb,
    projectTitle,
    shortsConfig.hookKeywords,
    shortsConfig.progressionKeywords,
  ).filter(
    (u) =>
      !excludeRanges.some(
        (ex) => Math.max(ex.startSec, u.startSec) < Math.min(ex.endSec, u.endSec),
      ),
  );

  if (units.length < 4) return null;

  const targetMin = Math.min(shortsConfig.minDurationSec, totalDurationSec);
  const targetMax = Math.min(shortsConfig.maxDurationSec, totalDurationSec);
  const targetIdeal = round3(Math.min(targetMax - 2.0, Math.max(targetMin + 4, 52)));

  // --- ACT 1: Opening Hook (tightly anchored to the true intro: first 35s or 10% of video) ---
  const openingLimit = Math.min(35, Math.max(18, totalDurationSec * 0.1));
  const openingCandidates = units.filter((u) => u.startSec <= openingLimit && u.durationSec <= 7.5);
  const hookUnit =
    [...(openingCandidates.length > 0 ? openingCandidates : units.slice(0, 4))].sort(
      (a, b) => b.hookScore - a.hookScore,
    )[0]!;

  // --- ACT 3: Climax / Reveal Payoff (from final 28% of video) ---
  const climaxFloor = Math.max(hookUnit.endSec + 10, totalDurationSec * 0.72);
  const climaxCandidates = units.filter((u) => u.startSec >= climaxFloor);
  const climaxUnit =
    [...(climaxCandidates.length > 0 ? climaxCandidates : units.slice(-4))].sort(
      (a, b) => b.climaxScore - a.climaxScore,
    )[0]!;

  // --- ACT 2: Chronological Progression Beats across the body ---
  const middleStart = hookUnit.endSec + 4.0;
  const middleEnd = climaxUnit.startSec - 4.0;
  const remainingBudget = Math.max(
    14,
    targetIdeal - hookUnit.durationSec - climaxUnit.durationSec,
  );

  const selectedMiddle: UtteranceUnit[] = [];
  if (middleEnd > middleStart + 8) {
    const bucketCount = 7;
    const bucketWidth = (middleEnd - middleStart) / bucketCount;
    const bucketBest: UtteranceUnit[] = [];

    for (let b = 0; b < bucketCount; b++) {
      const bStart = middleStart + b * bucketWidth;
      const bEnd = bStart + bucketWidth;
      const inBucket = units.filter(
        (u) => u.startSec >= bStart && u.endSec <= bEnd + 2.5,
      );
      if (inBucket.length === 0) continue;
      inBucket.sort((a, bUnit) => bUnit.progressionScore - a.progressionScore);
      bucketBest.push(inBucket[0]!);
    }

    const rankedMiddle = [...bucketBest].sort(
      (a, b) => b.progressionScore - a.progressionScore,
    );
    let middleDur = 0;

    for (const candidate of rankedMiddle) {
      if (middleDur + candidate.durationSec > remainingBudget + 3.0) continue;
      const overlaps = selectedMiddle.some(
        (existing) =>
          Math.max(existing.startSec, candidate.startSec) <
          Math.min(existing.endSec, candidate.endSec) + 2.0,
      );
      if (overlaps) continue;
      selectedMiddle.push(candidate);
      middleDur += candidate.durationSec;
    }

    if (hookUnit.durationSec + middleDur + climaxUnit.durationSec < targetMin) {
      const extraPool = units
        .filter((u) => u.startSec >= middleStart && u.endSec <= middleEnd)
        .sort((a, b) => b.progressionScore - a.progressionScore);

      for (const candidate of extraPool) {
        const projected =
          hookUnit.durationSec + middleDur + candidate.durationSec + climaxUnit.durationSec;
        if (projected > targetMax - 0.5) continue;
        const overlaps = selectedMiddle.some(
          (existing) =>
            Math.max(existing.startSec, candidate.startSec) <
            Math.min(existing.endSec, candidate.endSec) + 1.5,
        );
        if (overlaps) continue;
        selectedMiddle.push(candidate);
        middleDur += candidate.durationSec;
        if (projected >= targetMin + 3) break;
      }
    }

    selectedMiddle.sort((a, b) => a.startSec - b.startSec);
  }

  const rawSlices: HighlightSlice[] = [
    {
      startSec: hookUnit.startSec,
      endSec: hookUnit.endSec,
      act: 'hook',
      reason: `Opening hook ("${hookUnit.text.slice(0, 48)}")`,
      expandGameplay: false,
    },
    ...selectedMiddle.map((u): HighlightSlice => ({
      startSec: u.startSec,
      endSec: u.endSec,
      act: 'progression',
      reason: `Progression beat ("${u.text.slice(0, 48)}")`,
      expandGameplay: u.isVisualAction,
    })),
    {
      startSec: climaxUnit.startSec,
      endSec: climaxUnit.endSec,
      act: 'climax',
      reason: `Climax/payoff ("${climaxUnit.text.slice(0, 48)}")`,
      expandGameplay: climaxUnit.isVisualAction,
    },
  ];

  let totalSliceDur = rawSlices.reduce((sum, s) => sum + (s.endSec - s.startSec), 0);
  while (totalSliceDur > targetMax && rawSlices.length > 3) {
    rawSlices.splice(rawSlices.length - 2, 1);
    totalSliceDur = rawSlices.reduce((sum, s) => sum + (s.endSec - s.startSec), 0);
  }

  const avgEnergy = Math.min(100, Math.round(78 + Math.max(0, hookUnit.energyDb - medianEnergyDb) * 3));
  const openingHookScore = Math.min(100, Math.round(Math.max(75, hookUnit.hookScore)));
  const hookScore = Math.min(100, Math.round(Math.max(75, (hookUnit.hookScore + climaxUnit.climaxScore) / 2)));
  const cadenceScore = 90;
  const totalScore = Math.min(
    100,
    Math.round((openingHookScore * 0.35 + avgEnergy * 0.25 + hookScore * 0.25 + cadenceScore * 0.15) * 10) / 10,
  );

  return assembleShortFromSlices({
    shortIndex,
    projectTitle,
    hookText: buildHookHeadline(hookUnit.words, projectTitle),
    slices: rawSlices,
    score: totalScore,
    scoreBreakdown: {
      energyScore: avgEnergy,
      hookScore,
      cadenceScore,
      openingHookScore,
    },
    allSegments: segments,
    allCameraCues: cameraCues,
    allCaptionChunks: captionChunks,
    allSpeechIntervals: speechIntervals,
    availableSfx,
    shortsConfig,
    audioConfig,
  });
}

function resolveCuratedBeatToOutputRange(
  beat: CuratedShortBeat,
  segments: TimelineSegment[],
): { startSec: number; endSec: number } | null {
  const overlapping = segments.filter(
    (seg) => seg.sourceEndSec > beat.sourceStartSec && seg.sourceStartSec < beat.sourceEndSec,
  );
  if (overlapping.length === 0) return null;

  const first = overlapping[0]!;
  const last = overlapping[overlapping.length - 1]!;
  const startSec =
    mapSourceTimeToOutputTime(beat.sourceStartSec, segments) ??
    round3(first.outputStartSec + Math.max(0, beat.sourceStartSec - first.sourceStartSec));
  const endSec =
    mapSourceTimeToOutputTime(beat.sourceEndSec, segments) ??
    round3(last.outputStartSec + Math.min(last.durationSec, Math.max(0, beat.sourceEndSec - last.sourceStartSec)));

  if (endSec <= startSec + 0.2) return null;
  return { startSec: round3(startSec), endSec: round3(endSec) };
}

/**
 * Identifies the highest-retention 30-58s vertical Shorts from the edited timeline.
 * Supports:
 * - `curatedBeats`: Explicit story-audited source intervals with per-beat gameplay focus boxes.
 * - `narrative-arc`: Condenses long videos (> 85s with transcript) into a tight 3-act story
 *   (Hook 0-4s -> Key Progression Beats -> Climax/Payoff) discarding irrelevant traversal/meta-chatter.
 * - `contiguous-window`: Extracts the strongest contiguous 30-58s highlight window(s).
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

  // Curated story beats path: guarantees 100% coherent dialogue + exact subject focus per beat
  if (shortsConfig.curatedBeats && shortsConfig.curatedBeats.length > 0) {
    const curatedSlices: HighlightSlice[] = [];
    for (const beat of shortsConfig.curatedBeats) {
      const range = resolveCuratedBeatToOutputRange(beat, segments);
      if (!range) continue;
      curatedSlices.push({
        startSec: range.startSec,
        endSec: range.endSec,
        act: beat.act,
        reason: beat.label ?? `Curated ${beat.act} beat`,
        expandGameplay: beat.expandGameplay,
        gameplayFocusBox: beat.gameplayFocusBox,
      });
    }

    if (curatedSlices.length > 0) {
      const firstSlice = curatedSlices[0]!;
      const hookWords = words.filter(
        (w) => w.startSec >= firstSlice.startSec && w.endSec <= firstSlice.endSec,
      );
      return [
        assembleShortFromSlices({
          shortIndex: 0,
          projectTitle,
          hookText: buildHookHeadline(hookWords, projectTitle),
          slices: curatedSlices,
          score: 96,
          scoreBreakdown: {
            energyScore: 92,
            hookScore: 98,
            cadenceScore: 95,
            openingHookScore: 98,
          },
          allSegments: segments,
          allCameraCues: cameraCues,
          allCaptionChunks: captionChunks,
          allSpeechIntervals: speechIntervals,
          availableSfx,
          shortsConfig,
          audioConfig,
        }),
      ];
    }
  }

  if (
    shortsConfig.extractionMode === 'narrative-arc' &&
    totalDurationSec >= shortsConfig.maxDurationSec * 1.4 &&
    words.length >= 25
  ) {
    const narrativeShorts: ShortPlan[] = [];
    const excluded: Array<{ startSec: number; endSec: number }> = [];

    for (let i = 0; i < shortsConfig.count; i++) {
      const built = buildNarrativeArcShort({
        shortIndex: i,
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
        excludeRanges: excluded,
      });
      if (!built) break;
      narrativeShorts.push(built);
      for (const seg of built.segments) {
        if (seg.reason === 'progression') {
          excluded.push({ startSec: seg.sourceStartSec, endSec: seg.sourceEndSec });
        }
      }
    }

    if (narrativeShorts.length > 0) {
      return narrativeShorts;
    }
  }

  const normalizedHooks = shortsConfig.hookKeywords.map(normalizeText);
  interface WindowCandidate {
    startSec: number;
    endSec: number;
    score: number;
    energyScore: number;
    hookScore: number;
    cadenceScore: number;
    openingHookScore: number;
    hookText: string;
  }
  const candidates: WindowCandidate[] = [];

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
        Math.min(shortsConfig.maxDurationSec, Math.max(shortsConfig.minDurationSec, 48)),
        Math.min(shortsConfig.maxDurationSec, Math.max(shortsConfig.minDurationSec, 38)),
        Math.min(shortsConfig.maxDurationSec, shortsConfig.minDurationSec),
      ]),
    );

    const stepSec = 4;
    for (const targetDur of candidateDurations) {
      if (targetDur > totalDurationSec) continue;

      for (let start = 0; start + targetDur <= totalDurationSec + 0.5; start += stepSec) {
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

        const fullText = normalizeText(windowWords.map((w) => w.word).join(' '));
        const keywordHits = normalizedHooks.filter((kw) => kw.length > 0 && fullText.includes(kw)).length;
        const emphasisCount = windowWords.filter((w) => w.isEmphasis).length;
        const hookScore = Math.min(100, 30 + keywordHits * 18 + emphasisCount * 3);

        const wps = windowWords.length / Math.max(1, dur);
        const cadenceScore =
          windowWords.length > 0
            ? Math.min(100, Math.max(25, 100 - Math.abs(wps - 2.8) * 25))
            : 60;

        const openingText = normalizeText(openingWords.map((w) => w.word).join(' '));
        const openingHookHit = normalizedHooks.some((kw) => kw.length > 0 && openingText.includes(kw));
        const openingEmphasis = openingWords.some((w) => w.isEmphasis);
        const openingSegPeak = windowSegs[0] ? windowSegs[0].peakEnergyDb - medianEnergyDb : 0;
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
          openingHookScore * 0.35 + energyScore * 0.3 + hookScore * 0.2 + cadenceScore * 0.15,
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

  const selectedWindows: WindowCandidate[] = [];
  for (const cand of candidates) {
    if (selectedWindows.length >= shortsConfig.count) break;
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

  return selectedWindows.map((win, idx) =>
    assembleShortFromSlices({
      shortIndex: idx,
      projectTitle,
      hookText: win.hookText,
      slices: [
        {
          startSec: win.startSec,
          endSec: win.endSec,
          act: 'progression',
          reason: 'Contiguous high-retention highlight window',
          expandGameplay: false,
        },
      ],
      score: win.score,
      scoreBreakdown: {
        energyScore: win.energyScore,
        hookScore: win.hookScore,
        cadenceScore: win.cadenceScore,
        openingHookScore: win.openingHookScore,
      },
      allSegments: segments,
      allCameraCues: cameraCues,
      allCaptionChunks: captionChunks,
      allSpeechIntervals: speechIntervals,
      availableSfx,
      shortsConfig,
      audioConfig,
    }),
  );
}
