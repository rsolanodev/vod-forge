import { Easing, interpolate, spring } from 'remotion';
import type {
  CameraCue,
  CameraEasing,
  MusicTrackConfig,
  NormalizedBoundingBox,
  SpeechInterval,
  VideoDimensions,
} from '../../shared/index.js';

/**
 * Calibrated physics springs tuned to avoid artificial rubbery overshoot.
 */
export const SPRING_CONFIGS = {
  smooth: { damping: 24, stiffness: 120, mass: 0.95, overshootClamping: true },
  snappy: { damping: 22, stiffness: 190, mass: 0.85, overshootClamping: true },
  captionPop: { damping: 16, stiffness: 280, mass: 0.55 },
  calloutEnter: { damping: 20, stiffness: 160, mass: 0.8 },
} as const;

export const EASE_CINEMATIC = Easing.bezier(0.22, 1, 0.36, 1);
export const EASE_SMOOTH_IN_OUT = Easing.bezier(0.45, 0, 0.55, 1);

/**
 * Evaluates a camera cue's active envelope in [0, 1] at a given frame.
 * - Uses calibrated Remotion springs or smooth cubic-bezier easing, never harsh linear cuts.
 */
export function evaluateCameraCueEnvelope(
  frame: number,
  fps: number,
  cue: CameraCue,
): number {
  const startFrame = Math.round(cue.startSec * fps);
  const endFrame = Math.round(cue.endSec * fps);
  const durationFrames = Math.max(1, endFrame - startFrame);

  if (frame < startFrame || frame > endFrame) {
    return 0;
  }

  const localFrame = frame - startFrame;

  if (cue.kind === 'ken_burns' || cue.easing === 'ken_burns_smooth') {
    const progress = localFrame / durationFrames;
    // Gentle bell-shaped slow push-in and settle back so cuts never jump
    const rampIn = Math.min(1, progress / 0.72);
    const rampOut = progress > 0.78 ? 1 - (progress - 0.78) / 0.22 : 1;
    return EASE_SMOOTH_IN_OUT(rampIn) * EASE_SMOOTH_IN_OUT(Math.max(0, rampOut));
  }

  const releaseFrames = Math.max(6, Math.min(Math.round(fps * 0.45), Math.floor(durationFrames * 0.32)));
  const releaseStart = durationFrames - releaseFrames;

  const enterValue = evaluateEnterCurve(localFrame, fps, cue.easing, Math.min(Math.round(fps * 0.5), Math.floor(durationFrames * 0.38)));

  if (localFrame >= releaseStart) {
    const exitProgress = interpolate(
      localFrame,
      [releaseStart, durationFrames],
      [0, 1],
      { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' },
    );
    const exitFactor = 1 - EASE_SMOOTH_IN_OUT(exitProgress);
    return Math.max(0, Math.min(1, enterValue * exitFactor));
  }

  return Math.max(0, Math.min(1, enterValue));
}

function evaluateEnterCurve(
  localFrame: number,
  fps: number,
  easing: CameraEasing,
  enterDurationFrames: number,
): number {
  if (easing === 'spring_snappy') {
    return spring({
      frame: localFrame,
      fps,
      config: SPRING_CONFIGS.snappy,
    });
  }
  if (easing === 'spring_smooth') {
    return spring({
      frame: localFrame,
      fps,
      config: SPRING_CONFIGS.smooth,
    });
  }
  return interpolate(localFrame, [0, Math.max(1, enterDurationFrames)], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: EASE_CINEMATIC,
  });
}

/**
 * Computes CSS transform (scale + translate) to zoom smoothly toward a normalized
 * focusPoint [0, 1] while strictly clamping translations so black borders NEVER appear.
 */
export function computeClampedViewportTransform(
  scale: number,
  focusPoint: { x: number; y: number },
  viewportWidth: number,
  viewportHeight: number,
): { scale: number; translateX: number; translateY: number; cssTransform: string } {
  const safeScale = Math.max(1, scale);
  if (safeScale <= 1.0001) {
    return {
      scale: 1,
      translateX: 0,
      translateY: 0,
      cssTransform: 'scale(1)',
    };
  }

  // Desired offset to bring focusPoint toward center (0.5, 0.5)
  const rawTx = (0.5 - focusPoint.x) * viewportWidth * safeScale;
  const rawTy = (0.5 - focusPoint.y) * viewportHeight * safeScale;

  // Maximum translation before edges pull away from the viewport boundary
  const maxTx = ((safeScale - 1) * viewportWidth) / 2;
  const maxTy = ((safeScale - 1) * viewportHeight) / 2;

  const translateX = Math.max(-maxTx, Math.min(maxTx, rawTx));
  const translateY = Math.max(-maxTy, Math.min(maxTy, rawTy));

  return {
    scale: safeScale,
    translateX,
    translateY,
    cssTransform: `translate3d(${translateX.toFixed(2)}px, ${translateY.toFixed(2)}px, 0) scale(${safeScale.toFixed(4)})`,
  };
}

export interface ProportionalCropLayout {
  widthPx: number;
  heightPx: number;
  leftPx: number;
  topPx: number;
  uniformScale: number;
}

/**
 * Computes an exact 1:1 aspect-ratio-preserving cover layout for rendering a cropped
 * region (`cropBox`) of a source stream (`sourceDims`) inside a target container
 * (`containerDims`).
 *
 * Guarantees simultaneously:
 * 1. Uniform scaling (widthPx / heightPx === sourceDims.width / sourceDims.height) -> ZERO stretching.
 * 2. Full container coverage -> ZERO black bars.
 * 3. Strictly stays inside `cropBox` bounds -> ZERO baked-in HUD/webcam bleed.
 */
export function computeProportionalCropLayout(
  sourceDims: VideoDimensions,
  containerDims: VideoDimensions,
  cropBox: NormalizedBoundingBox,
): ProportionalCropLayout {
  const cropPxW = Math.max(1, cropBox.width * sourceDims.width);
  const cropPxH = Math.max(1, cropBox.height * sourceDims.height);

  // Single uniform scale factor so the cropped region covers the entire container without distortion
  const uniformScale = Math.max(
    containerDims.width / cropPxW,
    containerDims.height / cropPxH,
  );

  const widthPx = sourceDims.width * uniformScale;
  const heightPx = sourceDims.height * uniformScale;

  const cropCenterX = (cropBox.x + cropBox.width / 2) * sourceDims.width;
  const cropCenterY = (cropBox.y + cropBox.height / 2) * sourceDims.height;

  const desiredLeft = containerDims.width / 2 - cropCenterX * uniformScale;
  const desiredTop = containerDims.height / 2 - cropCenterY * uniformScale;

  // Clamp strictly within the cropBox window (never exposing outside cropBox or edges)
  const minLeft = containerDims.width - (cropBox.x + cropBox.width) * sourceDims.width * uniformScale;
  const maxLeft = -cropBox.x * sourceDims.width * uniformScale;
  const minTop = containerDims.height - (cropBox.y + cropBox.height) * sourceDims.height * uniformScale;
  const maxTop = -cropBox.y * sourceDims.height * uniformScale;

  const leftPx = Math.max(minLeft, Math.min(maxLeft, desiredLeft));
  const topPx = Math.max(minTop, Math.min(maxTop, desiredTop));

  return {
    widthPx,
    heightPx,
    leftPx,
    topPx,
    uniformScale,
  };
}

/**
 * Converts decibels to linear amplitude multiplier.
 */
export function dbToLinearGain(db: number): number {
  if (db <= -80) return 0;
  return Math.pow(10, db / 20);
}

/**
 * Evaluates frame-accurate auto-ducking volume for background music.
 * Smoothly attenuates music when speech is active (attackMs) and recovers
 * smoothly during pauses/transitions (releaseMs), with intro/outro fades.
 */
export function evaluateDuckingVolume(
  timeSec: number,
  totalDurationSec: number,
  music: MusicTrackConfig,
  speechIntervals: SpeechInterval[],
): number {
  const baseLinear = dbToLinearGain(music.baseVolumeDb);
  const duckedLinear = dbToLinearGain(music.duckedVolumeDb);
  const attackSec = Math.max(0.02, music.attackMs / 1000);
  const releaseSec = Math.max(0.05, music.releaseMs / 1000);

  // Compute ducking factor in [0, 1], where 1 = fully ducked (creator speaking), 0 = full music
  let duckFactor = 0;

  for (const interval of speechIntervals) {
    if (timeSec >= interval.startSec && timeSec <= interval.endSec) {
      duckFactor = 1;
      break;
    }
    // Approaching speech: smooth attack ramp down
    if (timeSec >= interval.startSec - attackSec && timeSec < interval.startSec) {
      const progress = (timeSec - (interval.startSec - attackSec)) / attackSec;
      duckFactor = Math.max(duckFactor, EASE_SMOOTH_IN_OUT(progress));
    }
    // Leaving speech: smooth release ramp up
    if (timeSec > interval.endSec && timeSec <= interval.endSec + releaseSec) {
      const progress = 1 - (timeSec - interval.endSec) / releaseSec;
      duckFactor = Math.max(duckFactor, EASE_SMOOTH_IN_OUT(progress));
    }
  }

  let gain = baseLinear + (duckedLinear - baseLinear) * duckFactor;

  // Intro fade-in
  if (music.fadeInSec > 0 && timeSec < music.fadeInSec) {
    gain *= Math.max(0, Math.min(1, timeSec / music.fadeInSec));
  }

  // Outro fade-out
  if (music.fadeOutSec > 0 && timeSec > totalDurationSec - music.fadeOutSec) {
    const remaining = Math.max(0, totalDurationSec - timeSec);
    gain *= Math.max(0, Math.min(1, remaining / music.fadeOutSec));
  }

  return Math.max(0, Math.min(1, gain));
}
