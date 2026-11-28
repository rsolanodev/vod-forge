import React from 'react';
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import type {
  CameraCue,
  ShortLayoutCue,
  ShortTemplate,
  TimelineSegment,
} from '../../shared/index.js';
import { useTheme } from '../themes/index.js';
import { ThemeBackdrop } from '../themes/ThemeBackdrop.js';
import {
  computeClampedViewportTransform,
  EASE_SMOOTH_IN_OUT,
  evaluateCameraCueEnvelope,
  SPRING_CONFIGS,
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

/**
 * Evaluates smooth [0..1] progress toward 'gameplay-expanded' layout
 * based on active ShortLayoutCues using calibrated spring-in / smooth ease-out.
 */
function evaluateGameplayExpandFactor(
  frame: number,
  fps: number,
  layoutCues: ShortLayoutCue[],
): number {
  let best = 0;
  for (const cue of layoutCues) {
    if (cue.mode !== 'gameplay-expanded') continue;
    const startFrame = Math.round(cue.startSec * fps);
    const endFrame = Math.round(cue.endSec * fps);
    if (frame < startFrame || frame > endFrame) continue;

    const local = frame - startFrame;
    const dur = Math.max(1, endFrame - startFrame);
    const enter = spring({
      frame: local,
      fps,
      config: SPRING_CONFIGS.smooth,
    });
    const releaseFrames = Math.max(8, Math.min(Math.round(fps * 0.45), Math.floor(dur * 0.3)));
    const releaseStart = dur - releaseFrames;
    let val = enter;
    if (local >= releaseStart) {
      const p = interpolate(local, [releaseStart, dur], [0, 1], {
        extrapolateLeft: 'clamp',
        extrapolateRight: 'clamp',
      });
      val = enter * (1 - EASE_SMOOTH_IN_OUT(p));
    }
    best = Math.max(best, Math.max(0, Math.min(1, val)));
  }
  return best;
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
  const theme = useTheme();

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
      <AbsoluteFill style={{ backgroundColor: theme.palette.strokeColor }}>
        <GameplayCanvas segments={segments} transform={cssTransform} />
      </AbsoluteFill>
    );
  }

  // --- MULTI-TRACK EXECUTION (Native Gameplay + Dedicated Facecam) ---
  const facecamStream = adapter.getFacecamStream();
  const facecamSrc = resolveSrc(facecamStream.src);
  const defaultPip = adapter.getDefaultPipBox();

  const gameplayScale =
    resolvedKind === 'ken_burns' && cue
      ? 1 + (cue.targetScale - 1) * envelope
      : 1;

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
  const borderRadius =
    isFullscreen || isSplit
      ? interpolate(t, [0, 1], [theme.decorations.frameRadiusPx, 0])
      : theme.decorations.frameRadiusPx;

  const gameplayWidthPct = isSplit ? interpolate(t, [0, 1], [100, 58]) : 100;

  return (
    <AbsoluteFill style={{ backgroundColor: theme.palette.strokeColor }}>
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

      <div
        style={{
          position: 'absolute',
          left: `${camLeftPct}%`,
          top: `${camTopPct}%`,
          width: `${camWidthPct}%`,
          height: `${camHeightPct}%`,
          borderRadius,
          overflow: 'hidden',
          border:
            isFullscreen && t > 0.9
              ? 'none'
              : `${theme.decorations.frameBorderWidthPx}px solid ${theme.palette.surfaceBorder}`,
          boxShadow:
            isFullscreen && t > 0.9
              ? 'none'
              : theme.decorations.frameGlow
                ? `0 18px 45px rgba(0, 0, 0, 0.55), 0 0 26px ${theme.palette.glowColor}`
                : '0 18px 45px rgba(0, 0, 0, 0.55)',
        }}
      >
        <CroppedStreamLayer
          src={facecamSrc}
          segments={segments}
          sourceDimensions={facecamStream.dimensions}
          containerDimensions={{
            width: Math.max(1, Math.round((width * camWidthPct) / 100)),
            height: Math.max(1, Math.round((height * camHeightPct) / 100)),
          }}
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
  layoutCues?: ShortLayoutCue[];
  template: ShortTemplate;
}

/**
 * <SmartCameraShort /> (9:16 Vertical ShortForm mode)
 * Renders webcam + gameplay framed inside the active ThemeConfig (<ThemeBackdrop />),
 * smoothly alternating between split-stack (cam top / gameplay bottom) and
 * gameplay-expanded when visual action demands full screen clarity.
 * Completely independent of single_track vs multi_track via VideoSourceAdapter.
 */
export const SmartCameraShort: React.FC<SmartCameraShortProps> = ({
  segments,
  cameraCues,
  layoutCues = [],
  template,
}) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const { adapter, resolveSrc } = useVideoSource();
  const theme = useTheme();
  const facecamStream = adapter.getFacecamStream();
  const facecamSrc = resolveSrc(facecamStream.src);

  const { cue, envelope } = getStrongestActiveCue(frame, fps, cameraCues);
  const expandFactor = evaluateGameplayExpandFactor(frame, fps, layoutCues);

  // Moderated, non-dizzying reaction zoom on facecam (max +12% gentle push)
  const facecamZoom =
    cue && cue.kind !== 'ken_burns' ? 1 + 0.12 * cue.intensity * envelope : 1;
  const gameplayMicroZoom =
    cue && cue.kind === 'ken_burns' ? 1 + (cue.targetScale - 1) * envelope : 1.02;

  const dividerBackground = theme.decorations.dividerGradient
    ? `linear-gradient(90deg, ${theme.palette.accentPrimary} 0%, ${theme.palette.gradientMid} 50%, ${theme.palette.accentSecondary} 100%)`
    : theme.palette.surfaceBorder;

  if (template === 'cinema-crop') {
    const focusZoom = cue ? 1 + 0.14 * cue.intensity * envelope : 1.02;
    return (
      <ThemeBackdrop>
        <GameplayCanvas
          segments={segments}
          verticalReframe
          transform={`scale(${focusZoom.toFixed(4)})`}
        />
      </ThemeBackdrop>
    );
  }

  if (template === 'floating-cam') {
    const safe = getSafeZoneRect('universal', width, height);
    const cardWidth = Math.round(width * 0.44);
    const cardHeight = Math.round(cardWidth * 0.72);
    const camOpacity = interpolate(expandFactor, [0, 1], [1, 0.25]);
    const camScale = interpolate(expandFactor, [0, 1], [facecamZoom, 0.82]);

    return (
      <ThemeBackdrop>
        <GameplayCanvas
          segments={segments}
          containerDimensions={{ width, height }}
          verticalReframe
          transform={`scale(${gameplayMicroZoom.toFixed(4)})`}
        />

        <div
          style={{
            position: 'absolute',
            top: safe.top + 18,
            left: safe.left,
            width: cardWidth,
            height: cardHeight,
            borderRadius: theme.decorations.frameRadiusPx,
            overflow: 'hidden',
            opacity: camOpacity,
            border: `${theme.decorations.frameBorderWidthPx}px solid ${theme.palette.surfaceBorder}`,
            boxShadow: theme.decorations.frameGlow
              ? `0 22px 48px rgba(0, 0, 0, 0.65), 0 0 28px ${theme.palette.glowColor}`
              : '0 22px 48px rgba(0, 0, 0, 0.65)',
            transform: `scale(${camScale.toFixed(4)})`,
            transformOrigin: 'top left',
          }}
        >
          <CroppedStreamLayer
            src={facecamSrc}
            segments={segments}
            sourceDimensions={facecamStream.dimensions}
            containerDimensions={{ width: cardWidth, height: cardHeight }}
            cropBox={facecamStream.cropBox}
            namePrefix="ShortFacecam"
          />
        </div>
      </ThemeBackdrop>
    );
  }

  // Default template: 'split-stack' with theme-styled framing & dynamic gameplay expansion.
  // Both top facecam and bottom gameplay receive exact live container pixel dimensions so
  // `computeProportionalCropLayout` keeps 100% true 1:1 pixel aspect ratio at every frame!
  const frameInset = 18;
  const borderWidth = theme.decorations.frameBorderWidthPx;
  const innerPanelWidth = Math.max(1, width - frameInset * 2 - borderWidth * 2);
  const topHeightPct = interpolate(expandFactor, [0, 1], [36, 18]);
  const bottomTopPct = topHeightPct;
  const facecamOpacity = interpolate(expandFactor, [0, 0.85, 1], [1, 0.92, 0.88]);

  const currentTopHeightPx = Math.max(1, Math.round((height * topHeightPct) / 100) - frameInset - 6);
  const currentBottomTopPx = Math.round((height * bottomTopPct) / 100) + 6;
  const currentBottomHeightPx = Math.max(1, height - currentBottomTopPx - frameInset);

  return (
    <ThemeBackdrop>
      {/* Top Panel: Framed Creator Facecam (exact proportional cover crop) */}
      <div
        style={{
          position: 'absolute',
          top: frameInset,
          left: frameInset,
          right: frameInset,
          height: currentTopHeightPx,
          borderRadius: theme.decorations.frameRadiusPx,
          overflow: 'hidden',
          opacity: facecamOpacity,
          border: `${borderWidth}px solid ${theme.palette.surfaceBorder}`,
          boxSizing: 'border-box',
          boxShadow: theme.decorations.frameGlow
            ? `0 12px 36px rgba(0, 0, 0, 0.6), 0 0 24px ${theme.palette.glowColor}`
            : '0 12px 32px rgba(0, 0, 0, 0.55)',
        }}
      >
        <CroppedStreamLayer
          src={facecamSrc}
          segments={segments}
          sourceDimensions={facecamStream.dimensions}
          containerDimensions={{
            width: innerPanelWidth,
            height: Math.max(1, currentTopHeightPx - borderWidth * 2),
          }}
          cropBox={facecamStream.cropBox}
          transform={`scale(${facecamZoom.toFixed(4)})`}
          namePrefix="ShortFacecam"
        />
      </div>

      {/* Bottom Panel: Framed Action-Centered Gameplay (exact proportional cover crop) */}
      <div
        style={{
          position: 'absolute',
          top: currentBottomTopPx,
          left: frameInset,
          right: frameInset,
          height: currentBottomHeightPx,
          borderRadius: theme.decorations.frameRadiusPx,
          overflow: 'hidden',
          border: `${borderWidth}px solid ${theme.palette.accentSecondary}`,
          boxSizing: 'border-box',
          boxShadow: theme.decorations.frameGlow
            ? `0 14px 40px rgba(0, 0, 0, 0.65), 0 0 24px ${theme.palette.glowColor}`
            : '0 14px 36px rgba(0, 0, 0, 0.55)',
        }}
      >
        <GameplayCanvas
          segments={segments}
          containerDimensions={{
            width: innerPanelWidth,
            height: Math.max(1, currentBottomHeightPx - borderWidth * 2),
          }}
          verticalReframe
          transform={`scale(${gameplayMicroZoom.toFixed(4)})`}
        />
      </div>

      {/* Signature Theme Neon Divider Bar between Facecam & Gameplay */}
      <div
        style={{
          position: 'absolute',
          top: `calc(${bottomTopPct.toFixed(2)}% - 3px)`,
          left: frameInset + 24,
          right: frameInset + 24,
          height: 6,
          borderRadius: 999,
          background: dividerBackground,
          boxShadow: theme.decorations.frameGlow
            ? `0 0 22px ${theme.palette.glowColor}`
            : undefined,
        }}
      />
    </ThemeBackdrop>
  );
};

export const SmartCameraLayer = SmartCamera;
