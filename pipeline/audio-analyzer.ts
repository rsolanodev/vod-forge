import fs from 'node:fs/promises';
import path from 'node:path';
import { runBinary } from './utils/exec.js';

export interface SilenceInterval {
  startSec: number;
  endSec: number;
  durationSec: number;
}

export interface EnergySample {
  timeSec: number;
  rmsDb: number;
  peakDb: number;
}

export interface LoudnessMeasurement {
  integratedLufs: number;
  truePeakDbTp: number;
  loudnessRangeLu: number;
  thresholdLufs: number;
}

export interface AudioAnalysisResult {
  silences: SilenceInterval[];
  energyTimeline: EnergySample[];
  medianEnergyDb: number;
  loudness: LoudnessMeasurement | null;
}

/**
 * Parses FFmpeg `silencedetect` stderr log into structured silence intervals.
 */
export function parseSilenceDetectOutput(stderr: string, totalDurationSec: number): SilenceInterval[] {
  const silences: SilenceInterval[] = [];
  const lines = stderr.split(/\r?\n/);
  let currentStart: number | null = null;

  const startRegex = /silence_start:\s*([0-9.+-]+)/;
  const endRegex = /silence_end:\s*([0-9.+-]+)(?:\s*\|\s*silence_duration:\s*([0-9.+-]+))?/;

  for (const line of lines) {
    const startMatch = line.match(startRegex);
    if (startMatch) {
      const startVal = Number(startMatch[1]);
      if (Number.isFinite(startVal)) {
        currentStart = Math.max(0, startVal);
      }
      continue;
    }

    const endMatch = line.match(endRegex);
    if (endMatch) {
      const endVal = Number(endMatch[1]);
      const durVal = endMatch[2] ? Number(endMatch[2]) : undefined;
      if (Number.isFinite(endVal)) {
        const start = currentStart ?? (durVal !== undefined ? Math.max(0, endVal - durVal) : 0);
        const end = Math.min(totalDurationSec, endVal);
        if (end > start) {
          silences.push({
            startSec: Math.round(start * 1000) / 1000,
            endSec: Math.round(end * 1000) / 1000,
            durationSec: Math.round((end - start) * 1000) / 1000,
          });
        }
        currentStart = null;
      }
    }
  }

  // Handle trailing silence reaching end of file
  if (currentStart !== null && currentStart < totalDurationSec) {
    silences.push({
      startSec: Math.round(currentStart * 1000) / 1000,
      endSec: Math.round(totalDurationSec * 1000) / 1000,
      durationSec: Math.round((totalDurationSec - currentStart) * 1000) / 1000,
    });
  }

  return silences.sort((a, b) => a.startSec - b.startSec);
}

/**
 * Parses FFmpeg `astats` + `ametadata=mode=print` output into time-indexed dB samples.
 */
export function parseEnergyTimeline(output: string): EnergySample[] {
  const samples: EnergySample[] = [];
  const lines = output.split(/\r?\n/);

  let currentTime: number | null = null;
  let currentRms: number | null = null;
  let currentPeak: number | null = null;

  const flush = () => {
    if (currentTime !== null && currentRms !== null) {
      samples.push({
        timeSec: currentTime,
        rmsDb: clampDb(currentRms),
        peakDb: clampDb(currentPeak ?? currentRms),
      });
    }
  };

  for (const line of lines) {
    const ptsMatch = line.match(/pts_time:([0-9.+-]+)/);
    if (ptsMatch) {
      flush();
      currentTime = Number(ptsMatch[1]);
      currentRms = null;
      currentPeak = null;
      continue;
    }

    const rmsMatch = line.match(/lavfi\.astats\.Overall\.RMS_level=([^\s]+)/);
    if (rmsMatch) {
      currentRms = parseDbValue(rmsMatch[1]!);
      continue;
    }

    const peakMatch = line.match(/lavfi\.astats\.Overall\.Peak_level=([^\s]+)/);
    if (peakMatch) {
      currentPeak = parseDbValue(peakMatch[1]!);
    }
  }
  flush();

  return samples;
}

function parseDbValue(raw: string): number {
  if (raw === '-inf' || raw === 'inf' || raw === 'nan') return -70;
  const val = Number(raw);
  return Number.isFinite(val) ? val : -70;
}

function clampDb(db: number): number {
  if (!Number.isFinite(db)) return -70;
  return Math.max(-70, Math.min(0, Math.round(db * 100) / 100));
}

export function computeMedianDb(samples: EnergySample[]): number {
  const active = samples
    .map((s) => s.rmsDb)
    .filter((db) => db > -55)
    .sort((a, b) => a - b);
  if (active.length === 0) return -28;
  const mid = Math.floor(active.length / 2);
  return active[mid]!;
}

/**
 * Runs FFmpeg silencedetect on the input audio/video file.
 */
export async function detectSilences(
  mediaPath: string,
  totalDurationSec: number,
  options: { noiseThresholdDb: number; minSilenceDurationSec: number },
): Promise<SilenceInterval[]> {
  const filter = `silencedetect=noise=${options.noiseThresholdDb}dB:d=${options.minSilenceDurationSec}`;
  const { stderr } = await runBinary('ffmpeg', [
    '-hide_banner',
    '-nostats',
    '-i',
    mediaPath,
    '-vn',
    '-af',
    filter,
    '-f',
    'null',
    '-',
  ]);
  return parseSilenceDetectOutput(stderr, totalDurationSec);
}

/**
 * Extracts a 4Hz (every 0.25s) RMS & Peak dB energy timeline via FFmpeg astats.
 */
export async function extractEnergyTimeline(mediaPath: string): Promise<EnergySample[]> {
  const filter = [
    'asetnsamples=n=11025:p=0',
    'astats=metadata=1:reset=1:measure_perchannel=none:measure_overall=RMS_level+Peak_level',
    'ametadata=mode=print:file=-',
  ].join(',');

  const { stdout, stderr } = await runBinary('ffmpeg', [
    '-hide_banner',
    '-nostats',
    '-i',
    mediaPath,
    '-vn',
    '-ar',
    '44100',
    '-ac',
    '1',
    '-af',
    filter,
    '-f',
    'null',
    '-',
  ]);

  const combined = stdout.length > 0 ? stdout : stderr;
  return parseEnergyTimeline(combined);
}

/**
 * Measures integrated LUFS loudness using FFmpeg EBU R128 loudnorm first pass.
 */
export async function measureLoudness(
  mediaPath: string,
  targetLufs = -14,
): Promise<LoudnessMeasurement | null> {
  try {
    const { stderr } = await runBinary('ffmpeg', [
      '-hide_banner',
      '-nostats',
      '-i',
      mediaPath,
      '-vn',
      '-af',
      `loudnorm=I=${targetLufs}:TP=-1.5:LRA=11:print_format=json`,
      '-f',
      'null',
      '-',
    ]);

    const jsonMatch = stderr.match(/\{[\s\S]*"input_i"[\s\S]*\}/);
    if (!jsonMatch) return null;

    const parsed = JSON.parse(jsonMatch[0]) as {
      input_i?: string;
      input_tp?: string;
      input_lra?: string;
      input_thresh?: string;
    };

    const integratedLufs = Number(parsed.input_i);
    if (!Number.isFinite(integratedLufs)) return null;

    return {
      integratedLufs,
      truePeakDbTp: Number(parsed.input_tp ?? -1.5),
      loudnessRangeLu: Number(parsed.input_lra ?? 7),
      thresholdLufs: Number(parsed.input_thresh ?? -24),
    };
  } catch {
    return null;
  }
}

/**
 * Generates a broadcast-normalized AAC/M4A voice sidecar targeting -14 LUFS (YouTube/Shorts standard).
 */
export async function normalizeAudioTrack(
  inputMediaPath: string,
  outputAudioPath: string,
  targetLufs: number,
  measurement: LoudnessMeasurement | null,
): Promise<boolean> {
  await fs.mkdir(path.dirname(outputAudioPath), { recursive: true });

  const loudnormFilter = measurement
    ? `loudnorm=I=${targetLufs}:TP=-1.5:LRA=11:measured_I=${measurement.integratedLufs}:measured_TP=${measurement.truePeakDbTp}:measured_LRA=${measurement.loudnessRangeLu}:measured_thresh=${measurement.thresholdLufs}:linear=true`
    : `loudnorm=I=${targetLufs}:TP=-1.5:LRA=11`;

  try {
    await runBinary('ffmpeg', [
      '-y',
      '-hide_banner',
      '-loglevel',
      'error',
      '-i',
      inputMediaPath,
      '-vn',
      '-af',
      loudnormFilter,
      '-c:a',
      'aac',
      '-b:a',
      '192k',
      '-ar',
      '48000',
      outputAudioPath,
    ]);
    return true;
  } catch {
    return false;
  }
}

export async function analyzeAudio(
  mediaPath: string,
  durationSec: number,
  options: {
    silenceThresholdDb: number;
    minSilenceDurationSec: number;
    targetVoiceLufs: number;
  },
): Promise<AudioAnalysisResult> {
  const [silences, energyTimeline, loudness] = await Promise.all([
    detectSilences(mediaPath, durationSec, {
      noiseThresholdDb: options.silenceThresholdDb,
      minSilenceDurationSec: options.minSilenceDurationSec,
    }),
    extractEnergyTimeline(mediaPath),
    measureLoudness(mediaPath, options.targetVoiceLufs),
  ]);

  const medianEnergyDb = computeMedianDb(energyTimeline);
  return {
    silences,
    energyTimeline,
    medianEnergyDb,
    loudness,
  };
}
