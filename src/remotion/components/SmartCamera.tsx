import React from 'react';
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from 'remotion';
import type { CameraCue, ShortTemplate, TimelineSegment } from '../../shared/index.js';
import {
  computeClampedViewportTransform,
  evaluateCameraCueEnvelope,
} from '../utils/motion.js';
import { getSafeZoneRect } from '../utils/safe-zones.js';
import { CroppedStreamLayer, GameplayCanvas } from './GameplayCanvas.js';
import { useVideoSource } from './VideoSourceContext.js';

interface ActiveCueState {
  cue: CameraCue | null;
  envelope: number;
}

function getStrongestActiveCue(
  frame: number,
  fps: number,
  cameraCues: CameraCue[],
): ActiveCueState {
  let bestCue: CameraCue | null = null;
  let bestEnvelope = 0;

  for (const cue of cameraCues) {
    const env = evaluateCameraCueEnvelope(frame, fps, cue);
    if (env > bestEnvelope) {
      bestEnvelope = env;
      bestCue = cue;
    }
  }
  return { cue: bestCue, envelope: bestEnvelope };
}

export interface SmartCameraLongProps {
  segments: TimelineSegment[];
  cameraCues: CameraCue[];
}

/**
 * <SmartCamera /> (16:9 LongForm mode)
 * Consumes VideoSourceAdapter so compositions never hardcode single-track logic:
 * - single_track: executes smooth clamped zoom toward webcamBoundingBox or subtle Ken Burns.
 * - multi_track : executes native fullscreen facecam cuts, animated PiP emphasis, and
 *                 crisp side-by-side split-screen transitions without any crop resolution loss.
 */
export const SmartCamera: React.FC<SmartCameraLongProps> = ({ segments, cameraCues }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const { adapter, resolveSrc } = useVideoSource();

  const { cue, envelope } = getStrongestActiveCue(frame, fps, cameraCues);
  const resolvedKind = cue ? adapter.resolveCameraCueKind(cue.kind) : null;

  // --- SINGLE TRACK EXECUTION ---
  if (!adapter.capabilities.supportsDynamicPip) {
    const targetScale =
      cue && envelope > 0.001
        ? 1 + (adapter.clampZoomScale(cue.targetScale) - 1) * envelope
        : 1;
    const focusPoint = cue?.focusPoint ?? { x: 0.5, y: 0.5 };
    const { cssTransform } = computeClampedViewportTransform(
      targetScale,
      focusPoint,
      width,
      height,
    );

    return (
      <AbsoluteFill style={{ backgroundColor: '#07090d' }}>
        <GameplayCanvas segments={segments} transform={cssTransform} />
      </AbsoluteFill>
    );
  }

  // --- MULTI-TRACK EXECUTION (Native Gameplay + Dedicated Facecam) ---
  const facecamStream = adapter.getFacecamStream();
  const facecamSrc = resolveSrc(facecamStream.src);
  const defaultPip = adapter.getDefaultPipBox();

  // Compute subtle Ken Burns on gameplay when calm
  const gameplayScale =
    resolvedKind === 'ken_burns' && cue
      ? 1 + (cue.targetScale - 1) * envelope
      : 1;

  // Compute animated PiP / Fullscreen / Split-Screen geometry
  const isFullscreen = resolvedKind === 'fullscreen_facecam';
  const isSplit = resolvedKind === 'split_screen';
  const isPipEmphasized = resolvedKind === 'pip_emphasized' || resolvedKind === 'zoom_webcam';

  const pipTargetLeft = isFullscreen
    ? 0
    : isSplit
      ? 0.58
      : isPipEmphasized
        ? Math.max(0.04, Math.min(0.64, defaultPip.x - 0.04))
        : defaultPip.x;
  const pipTargetTop = isFullscreen
    ? 0
    : isSplit
      ? 0
      : isPipEmphasized
        ? Math.max(0.04, Math.min(0.58, defaultPip.y - 0.04))
        : defaultPip.y;
  const pipTargetWidth = isFullscreen
    ? 1
    : isSplit
      ? 0.42
      : isPipEmphasized
        ? Math.min(0.34, defaultPip.width * 1.32)
        : defaultPip.width;
  const pipTargetHeight = isFullscreen
    ? 1
    : isSplit
      ? 1
      : isPipEmphasized
        ? Math.min(0.4, defaultPip.height * 1.32)
        : defaultPip.height;

  const t = isFullscreen || isSplit || isPipEmphasized ? envelope : 0;

  const camLeftPct = interpolate(t, [0, 1], [defaultPip.x * 100, pipTargetLeft * 100]);
  const camTopPct = interpolate(t, [0, 1], [defaultPip.y * 100, pipTargetTop * 100]);
  const camWidthPct = interpolate(t, [0, 1], [defaultPip.width * 100, pipTargetWidth * 100]);
  const camHeightPct = interpolate(t, [0, 1], [defaultPip.height * 100, pipTargetHeight * 100]);
  const borderRadius = isFullscreen || isSplit ? interpolate(t, [0, 1], [18, 0]) : 18;

  const gameplayWidthPct = isSplit ? interpolate(t, [0, 1], [100, 58]) : 100;

  return (
    <AbsoluteFill style={{ backgroundColor: '#07090d' }}>
      {/* Dedicated Gameplay Layer */}
      <div
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          width: `${gameplayWidthPct}%`,
          height: '100%',
          overflow: 'hidden',
        }}
      >
        <GameplayCanvas
          segments={segments}
          transform={`scale(${gameplayScale.toFixed(4)})`}
        />
      </div>

      {/* Dedicated Facecam Layer (PiP -> Emphasized -> Split-Screen -> Fullscreen) */}
      <div
        style={{
          position: 'absolute',
          left: `${camLeftPct}%`,
          top: `${camTopPct}%`,
          width: `${camWidthPct}%`,
          height: `${camHeightPct}%`,
          borderRadius,
          overflow: 'hidden',
          boxShadow:
            isFullscreen && t > 0.9
              ? 'none'
              : '0 18px 45px rgba(0, 0, 0, 0.55), 0 0 0 3px rgba(255, 255, 255, 0.16)',
        }}
      >
        <CroppedStreamLayer
          src={facecamSrc}
          segments={segments}
          cropBox={facecamStream.cropBox}
          namePrefix="Facecam"
        />
      </div>
    </AbsoluteFill>
  );
};

export interface SmartCameraShortProps {
  segments: TimelineSegment[];
  cameraCues: CameraCue[];
  template: ShortTemplate;
}

/**
 * <SmartCameraShort /> (9:16 Vertical ShortForm mode)
 * Renders webcam + gameplay using the active Short template, completely independent
 * of whether the underlying source is single_track or multi_track.
 */
export const SmartCameraShort: React.FC<SmartCameraShortProps> = ({
  segments,
  cameraCues,
  template,
}) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const { adapter, resolveSrc } = useVideoSource();
  const facecamStream = adapter.getFacecamStream();
  const facecamSrc = resolveSrc(facecamStream.src);

  const { cue, envelope } = getStrongestActiveCue(frame, fps, cameraCues);
  const facecamZoom =
    cue && cue.kind !== 'ken_burns' ? 1 + 0.14 * cue.intensity * envelope : 1;
  const gameplayMicroZoom =
    cue && cue.kind === 'ken_burns' ? 1 + (cue.targetScale - 1) * envelope : 1.03;

  if (template === 'cinema-crop') {
    const focusZoom = cue ? 1 + 0.16 * cue.intensity * envelope : 1.02;
    return (
      <AbsoluteFill style={{ backgroundColor: '#06080c' }}>
        <GameplayCanvas
          segments={segments}
          verticalReframe
          transform={`scale(${focusZoom.toFixed(4)})`}
        />
      </AbsoluteFill>
    );
  }

  if (template === 'floating-cam') {
    const safe = getSafeZoneRect('universal', width, height);
    const cardWidth = Math.round(width * 0.44);
    const cardHeight = Math.round(cardWidth * 0.72);
    return (
      <AbsoluteFill style={{ backgroundColor: '#06080c' }}>
        <GameplayCanvas
          segments={segments}
          verticalReframe
          transform={`scale(${gameplayMicroZoom.toFixed(4)})`}
        />

        {/* Stylized floating creator cam inside top safe zone */}
        <div
          style={{
            position: 'absolute',
            top: safe.top + 18,
            left: safe.left,
            width: cardWidth,
            height: cardHeight,
            borderRadius: 26,
            overflow: 'hidden',
            border: '4px solid rgba(255, 255, 255, 0.85)',
            boxShadow: '0 22px 48px rgba(0, 0, 0, 0.65)',
            transform: `scale(${facecamZoom.toFixed(4)})`,
            transformOrigin: 'top left',
          }}
        >
          <CroppedStreamLayer
            src={facecamSrc}
            segments={segments}
            cropBox={facecamStream.cropBox}
            namePrefix="ShortFacecam"
          />
        </div>
      </AbsoluteFill>
    );
  }

  // Default template: 'split-stack' — Top 38% webcam, Bottom 62% action-centered gameplay
  const topHeightPct = 38;
  const bottomHeightPct = 62;

  return (
    <AbsoluteFill style={{ backgroundColor: '#06080c' }}>
      {/* Top Panel: Creator Facecam */}
      <div
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          width: '100%',
          height: `${topHeightPct}%`,
          overflow: 'hidden',
        }}
      >
        <CroppedStreamLayer
          src={facecamSrc}
          segments={segments}
          cropBox={facecamStream.cropBox}
          transform={`scale(${facecamZoom.toFixed(4)})`}
          namePrefix="ShortFacecam"
        />
      </div>

      {/* Bottom Panel: Action-Centered Gameplay */}
      <div
        style={{
          position: 'absolute',
          top: `${topHeightPct}%`,
          left: 0,
          width: '100%',
          height: `${bottomHeightPct}%`,
          overflow: 'hidden',
        }}
      >
        <GameplayCanvas
          segments={segments}
          verticalReframe
          transform={`scale(${gameplayMicroZoom.toFixed(4)})`}
        />
      </div>

      {/* Clean subtle separator bar between facecam & gameplay */}
      <div
        style={{
          position: 'absolute',
          top: `calc(${topHeightPct}% - 3px)`,
          left: 0,
          width: '100%',
          height: 6,
          background:
            'linear-gradient(90deg, rgba(14,165,233,0.85) 0%, rgba(168,85,247,0.9) 50%, rgba(244,63,94,0.85) 100%)',
          boxShadow: '0 0 18px rgba(168, 85, 247, 0.55)',
        }}
      />
    </AbsoluteFill>
  );
};

export const SmartCameraLayer = SmartCamera;
