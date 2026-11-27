import { runBinary } from './utils/exec.js';

export interface MediaProbeResult {
  width: number;
  height: number;
  fps: number;
  durationSec: number;
  hasAudio: boolean;
  audioSampleRate?: number;
}

interface FFprobeStream {
  codec_type?: string;
  width?: number;
  height?: number;
  r_frame_rate?: string;
  avg_frame_rate?: string;
  duration?: string;
  sample_rate?: string;
}

interface FFprobeOutput {
  streams?: FFprobeStream[];
  format?: {
    duration?: string;
  };
}

function parseFrameRate(raw?: string): number {
  if (!raw || raw === '0/0') return 30;
  const parts = raw.split('/');
  if (parts.length === 2) {
    const num = Number(parts[0]);
    const den = Number(parts[1]);
    if (Number.isFinite(num) && Number.isFinite(den) && den > 0) {
      return Math.round((num / den) * 100) / 100;
    }
  }
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 30;
}

export async function probeMedia(filePath: string): Promise<MediaProbeResult> {
  const { stdout } = await runBinary('ffprobe', [
    '-v',
    'error',
    '-print_format',
    'json',
    '-show_format',
    '-show_streams',
    filePath,
  ]);

  const data = JSON.parse(stdout) as FFprobeOutput;
  const streams = data.streams ?? [];
  const videoStream = streams.find((s) => s.codec_type === 'video');
  const audioStream = streams.find((s) => s.codec_type === 'audio');

  if (!videoStream || !videoStream.width || !videoStream.height) {
    throw new Error(`No valid video stream found in ${filePath}`);
  }

  const durationRaw = data.format?.duration ?? videoStream.duration;
  const durationSec = Number(durationRaw);
  if (!Number.isFinite(durationSec) || durationSec <= 0) {
    throw new Error(`Could not determine valid duration for ${filePath}`);
  }

  const fps = parseFrameRate(videoStream.avg_frame_rate ?? videoStream.r_frame_rate);

  return {
    width: videoStream.width,
    height: videoStream.height,
    fps,
    durationSec,
    hasAudio: Boolean(audioStream),
    audioSampleRate: audioStream?.sample_rate ? Number(audioStream.sample_rate) : undefined,
  };
}
