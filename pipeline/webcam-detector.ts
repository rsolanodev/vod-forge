import type {
  PixelBoundingBox,
  SingleTrackSourceConfig,
  VideoDimensions,
} from '../src/shared/index.js';
import { normalizeBoundingBox } from '../src/shared/index.js';
import { runBinary } from './utils/exec.js';

export interface ResolvedWebcamRegion {
  pixelBox: PixelBoundingBox;
  normalizedBox: { x: number; y: number; width: number; height: number };
  method: 'configured' | 'auto_corner_motion' | 'default_hint';
}

type CornerKey = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';

function getCornerCandidateBox(corner: CornerKey, frame: VideoDimensions): PixelBoundingBox {
  // Typical streaming webcam overlay occupies ~22% width x ~26% height with slight edge padding
  const width = Math.round(frame.width * 0.22);
  const height = Math.round(frame.height * 0.26);
  const padX = Math.round(frame.width * 0.02);
  const padY = Math.round(frame.height * 0.03);

  switch (corner) {
    case 'top-left':
      return { x: padX, y: padY, width, height };
    case 'top-right':
      return { x: frame.width - width - padX, y: padY, width, height };
    case 'bottom-left':
      return { x: padX, y: frame.height - height - padY, width, height };
    case 'bottom-right':
      return { x: frame.width - width - padX, y: frame.height - height - padY, width, height };
  }
}

function clampPixelBox(box: PixelBoundingBox, frame: VideoDimensions): PixelBoundingBox {
  const x = Math.max(0, Math.min(frame.width - 16, Math.round(box.x)));
  const y = Math.max(0, Math.min(frame.height - 16, Math.round(box.y)));
  const width = Math.max(16, Math.min(frame.width - x, Math.round(box.width)));
  const height = Math.max(16, Math.min(frame.height - y, Math.round(box.height)));
  return { x, y, width, height };
}

/**
 * Lightweight heuristic detector: samples a few frames in each corner and measures
 * visual edge/saturation signal via FFmpeg `signalstats` to pick the most likely webcam corner
 * when `webcamBoundingBox` is not explicitly configured.
 */
async function scoreCornerCandidate(
  videoPath: string,
  box: PixelBoundingBox,
  sampleTimeSec: number,
): Promise<number> {
  try {
    const { stderr } = await runBinary('ffmpeg', [
      '-hide_banner',
      '-ss',
      sampleTimeSec.toFixed(2),
      '-i',
      videoPath,
      '-vframes',
      '1',
      '-vf',
      `crop=${box.width}:${box.height}:${box.x}:${box.y},signalstats,metadata=mode=print:file=-`,
      '-f',
      'null',
      '-',
    ]);
    const satMatch = stderr.match(/SATAVG=([0-9.]+)/);
    const yAvgMatch = stderr.match(/YAVG=([0-9.]+)/);
    const sat = satMatch ? Number(satMatch[1]) : 0;
    const yAvg = yAvgMatch ? Number(yAvgMatch[1]) : 0;
    // Prefer illuminated corners with realistic skin/studio chroma over flat dark UI corners
    return sat * 0.6 + (yAvg > 35 && yAvg < 225 ? yAvg * 0.4 : 0);
  } catch {
    return 0;
  }
}

export async function resolveWebcamRegion(
  sourceConfig: SingleTrackSourceConfig,
  frame: VideoDimensions,
  durationSec: number,
): Promise<ResolvedWebcamRegion> {
  if (sourceConfig.webcamBoundingBox) {
    const pixelBox = clampPixelBox(sourceConfig.webcamBoundingBox, frame);
    return {
      pixelBox,
      normalizedBox: normalizeBoundingBox(pixelBox, frame),
      method: 'configured',
    };
  }

  if (sourceConfig.webcamHintCorner && sourceConfig.webcamHintCorner !== 'auto') {
    const pixelBox = getCornerCandidateBox(sourceConfig.webcamHintCorner, frame);
    return {
      pixelBox,
      normalizedBox: normalizeBoundingBox(pixelBox, frame),
      method: 'default_hint',
    };
  }

  // Auto-evaluate the four standard streamer webcam corners
  const corners: CornerKey[] = ['bottom-right', 'bottom-left', 'top-right', 'top-left'];
  const sampleTime = Math.min(Math.max(1, durationSec * 0.25), Math.max(0.5, durationSec - 0.5));

  let bestCorner: CornerKey = 'bottom-right';
  let bestScore = -1;

  for (const corner of corners) {
    const candidate = getCornerCandidateBox(corner, frame);
    const score = await scoreCornerCandidate(sourceConfig.videoPath, candidate, sampleTime);
    if (score > bestScore) {
      bestScore = score;
      bestCorner = corner;
    }
  }

  const pixelBox = getCornerCandidateBox(bestCorner, frame);
  return {
    pixelBox,
    normalizedBox: normalizeBoundingBox(pixelBox, frame),
    method: bestScore > 0 ? 'auto_corner_motion' : 'default_hint',
  };
}
