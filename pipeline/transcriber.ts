import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { z } from 'zod';
import type { TranscriptionConfig } from '../src/shared/index.js';
import { runBinary } from './utils/exec.js';

export const RawTranscriptWordSchema = z.object({
  word: z.string().min(1),
  startSec: z.number().min(0),
  endSec: z.number().positive(),
  confidence: z.number().min(0).max(1).default(1),
});

export const RawTranscriptSchema = z.object({
  language: z.string().default('unknown'),
  words: z.array(RawTranscriptWordSchema),
});

export type RawTranscriptWord = z.infer<typeof RawTranscriptWordSchema>;
export type RawTranscript = z.infer<typeof RawTranscriptSchema>;

export interface TranscriptionResult {
  transcript: RawTranscript;
  providerUsed: 'faster-whisper' | 'json' | 'none';
  warning?: string;
}

export async function transcribeMedia(
  mediaPath: string,
  config: TranscriptionConfig,
  projectRoot: string,
): Promise<TranscriptionResult> {
  if (config.provider === 'none') {
    return {
      transcript: { language: config.language ?? 'unknown', words: [] },
      providerUsed: 'none',
    };
  }

  if (config.provider === 'json') {
    if (!config.transcriptJsonPath) {
      throw new Error('transcription.transcriptJsonPath is required when provider is "json".');
    }
    const resolved = path.resolve(projectRoot, config.transcriptJsonPath);
    const raw = JSON.parse(await fs.readFile(resolved, 'utf-8')) as unknown;
    const parsed = RawTranscriptSchema.parse(raw);
    return {
      transcript: parsed,
      providerUsed: 'json',
    };
  }

  // Try faster-whisper
  const scriptPath = path.resolve(projectRoot, 'pipeline', 'scripts', 'transcribe.py');
  const tempOutputPath = path.join(os.tmpdir(), `vod-forge-transcript-${Date.now()}.json`);

  const args = [
    scriptPath,
    '--input',
    mediaPath,
    '--output',
    tempOutputPath,
    '--model',
    config.model,
    '--device',
    config.device,
  ];
  if (config.language) {
    args.push('--language', config.language);
  }

  try {
    await runBinary(config.pythonExecutable, args, { cwd: projectRoot });
    const raw = JSON.parse(await fs.readFile(tempOutputPath, 'utf-8')) as unknown;
    const parsed = RawTranscriptSchema.parse(raw);
    await fs.rm(tempOutputPath, { force: true });
    return {
      transcript: parsed,
      providerUsed: 'faster-whisper',
    };
  } catch (error) {
    await fs.rm(tempOutputPath, { force: true });
    const message = error instanceof Error ? error.message : String(error);

    if (config.provider === 'faster-whisper') {
      throw new Error(
        `faster-whisper transcription failed. Ensure Python and "pip install faster-whisper" are installed.\nDetails: ${message}`,
      );
    }

    // provider === 'auto': degrade gracefully with an actionable warning
    return {
      transcript: { language: config.language ?? 'unknown', words: [] },
      providerUsed: 'none',
      warning:
        'faster-whisper unavailable; continuing without word-level captions. Install with `pip install faster-whisper` or set `transcription.provider: "json"`.',
    };
  }
}
