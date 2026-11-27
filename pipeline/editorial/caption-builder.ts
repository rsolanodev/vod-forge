import type {
  CaptionChunk,
  CaptionsConfig,
  TimelineSegment,
  WordTiming,
} from '../../src/shared/index.js';
import type { EnergySample } from '../audio-analyzer.js';
import type { RawTranscriptWord } from '../transcriber.js';
import { mapSourceTimeToOutputTime } from './pacing.js';

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function normalizeToken(word: string): string {
  return word
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

function findLocalPeakDb(energyTimeline: EnergySample[], sourceTimeSec: number): number {
  let closestDb = -28;
  let minDiff = Number.POSITIVE_INFINITY;
  for (const sample of energyTimeline) {
    const diff = Math.abs(sample.timeSec - sourceTimeSec);
    if (diff < minDiff) {
      minDiff = diff;
      closestDb = sample.rmsDb;
    }
    if (sample.timeSec > sourceTimeSec + 0.5) break;
  }
  return closestDb;
}

/**
 * Projects raw word-level timestamps onto the edited timeline, marks emphasis words,
 * and groups them into high-legibility 2-4 word caption chunks.
 */
export function buildCaptionsFromTranscript(
  rawWords: RawTranscriptWord[],
  segments: TimelineSegment[],
  energyTimeline: EnergySample[],
  medianEnergyDb: number,
  hookKeywords: string[],
  config: CaptionsConfig,
): { words: WordTiming[]; chunks: CaptionChunk[] } {
  const normalizedHooks = new Set(
    hookKeywords.flatMap((kw) => kw.split(/\s+/).map(normalizeToken)).filter((t) => t.length >= 3),
  );

  const mappedWords: WordTiming[] = [];

  for (const raw of rawWords) {
    const midSource = (raw.startSec + raw.endSec) / 2;
    const outStart = mapSourceTimeToOutputTime(raw.startSec, segments);
    const outEnd = mapSourceTimeToOutputTime(raw.endSec, segments);
    const outMid = mapSourceTimeToOutputTime(midSource, segments);

    if (outStart === null && outEnd === null && outMid === null) {
      continue;
    }

    const startSec = outStart ?? Math.max(0, (outMid ?? outEnd!) - (raw.endSec - raw.startSec) / 2);
    const endSec = Math.max(
      round3(startSec + 0.05),
      outEnd ?? round3(startSec + (raw.endSec - raw.startSec)),
    );

    const token = normalizeToken(raw.word);
    const localDb = findLocalPeakDb(energyTimeline, midSource);
    const hasExclamation = /[!?¡¿]$/.test(raw.word);
    const isAllCaps = raw.word.length >= 3 && raw.word === raw.word.toUpperCase() && /[A-ZÁÉÍÓÚÑ]/.test(raw.word);
    const isKeyword = normalizedHooks.has(token);
    const isVocalSpike = localDb >= medianEnergyDb + 4.5;

    mappedWords.push({
      word: raw.word.trim(),
      sourceStartSec: round3(raw.startSec),
      sourceEndSec: round3(raw.endSec),
      startSec: round3(startSec),
      endSec: round3(endSec),
      confidence: raw.confidence,
      isEmphasis: Boolean(hasExclamation || isAllCaps || isKeyword || isVocalSpike),
    });
  }

  mappedWords.sort((a, b) => a.startSec - b.startSec);

  const chunks: CaptionChunk[] = [];
  let buffer: WordTiming[] = [];

  const flushChunk = () => {
    if (buffer.length === 0) return;
    const first = buffer[0]!;
    const last = buffer[buffer.length - 1]!;
    chunks.push({
      id: `cap-${String(chunks.length + 1).padStart(4, '0')}`,
      startSec: first.startSec,
      endSec: Math.max(round3(first.startSec + 0.12), last.endSec),
      text: buffer.map((w) => w.word).join(' '),
      words: buffer,
    });
    buffer = [];
  };

  for (let i = 0; i < mappedWords.length; i++) {
    const word = mappedWords[i]!;
    const prev = buffer[buffer.length - 1];

    // Break chunk on natural pauses (> 0.42s) or timeline jump
    if (prev && word.startSec - prev.endSec > 0.42) {
      flushChunk();
    }

    buffer.push(word);

    const endsSentence = /[.!?¡¿,;:]$/.test(word.word);
    const reachedMax = buffer.length >= config.maxWordsPerChunk;
    const reachedMinAndPunct = buffer.length >= config.minWordsPerChunk && endsSentence;
    const charCount = buffer.reduce((acc, w) => acc + w.word.length + 1, 0);

    if (reachedMax || reachedMinAndPunct || (buffer.length >= config.minWordsPerChunk && charCount >= 22)) {
      flushChunk();
    }
  }
  flushChunk();

  return { words: mappedWords, chunks };
}
