import React from 'react';
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import type { Callout, SafeZoneProfile } from '../../shared/index.js';
import { useTheme } from '../themes/index.js';
import { SPRING_CONFIGS } from '../utils/motion.js';
import { getSafeZoneRect } from '../utils/safe-zones.js';

export interface CalloutOverlayProps {
  callouts: Callout[];
  safeZoneProfile?: SafeZoneProfile;
  isVertical?: boolean;
  /** Optional seam vertical percentage (e.g. 38 for split-stack) so hook banners frame cleanly without covering the creator's face */
  verticalSeamPct?: number;
}

export const CalloutOverlay: React.FC<CalloutOverlayProps> = ({
  callouts,
  safeZoneProfile = 'universal',
  isVertical = false,
  verticalSeamPct,
}) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const theme = useTheme();
  const safe = isVertical
    ? getSafeZoneRect(safeZoneProfile, width, height)
    : { top: 48, bottom: 48, left: 56, right: 56, safeWidth: width - 112, safeHeight: height - 96 };

  return (
    <AbsoluteFill style={{ pointerEvents: 'none' }}>
      {callouts.map((callout) => {
        const startFrame = Math.round(callout.startSec * fps);
        const endFrame = Math.round(callout.endSec * fps);
        if (frame < startFrame || frame > endFrame) return null;

        const localFrame = frame - startFrame;
        const durationFrames = Math.max(1, endFrame - startFrame);

        const enter = spring({
          frame: localFrame,
          fps,
          config: SPRING_CONFIGS.calloutEnter,
        });

        const exit = interpolate(
          localFrame,
          [Math.max(0, durationFrames - 10), durationFrames],
          [1, 0],
          { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' },
        );

        const opacity = Math.min(1, enter * exit);
        const translateY = interpolate(enter, [0, 1], [-22, 0]);

        const posStyle: React.CSSProperties =
          callout.position === 'top-left'
            ? {
                position: 'absolute',
                top: safe.top,
                left: safe.left,
              }
            : callout.position === 'bottom-safe'
              ? {
                  position: 'absolute',
                  bottom: safe.bottom + 140,
                  left: safe.left,
                  width: safe.safeWidth,
                  display: 'flex',
                  justifyContent: 'center',
                }
              : {
                  position: 'absolute',
                  top:
                    isVertical && verticalSeamPct !== undefined
                      ? Math.round((height * verticalSeamPct) / 100) - 42
                      : safe.top + 8,
                  left: safe.left,
                  width: safe.safeWidth,
                  display: 'flex',
                  justifyContent: 'center',
                };

        const isHookBanner = callout.style === 'hook-banner';
        const borderGrad = `linear-gradient(${theme.palette.gradientAngleDeg}deg, ${theme.palette.gradientStart}, ${theme.palette.gradientMid}, ${theme.palette.gradientEnd})`;

        return (
          <div
            key={callout.id}
            style={{
              ...posStyle,
              opacity,
              transform: `translateY(${translateY.toFixed(2)}px)`,
            }}
          >
            <div
              style={{
                padding: isHookBanner ? 3 : 2,
                borderRadius: isHookBanner ? 20 : 999,
                background: isHookBanner ? borderGrad : theme.palette.surfaceBorder,
                boxShadow: theme.decorations.frameGlow
                  ? `0 16px 40px rgba(0, 0, 0, 0.65), 0 0 28px ${theme.palette.glowColor}`
                  : '0 14px 36px rgba(0, 0, 0, 0.5)',
                maxWidth: isVertical ? safe.safeWidth : 720,
              }}
            >
              <div
                style={{
                  padding: isHookBanner ? '14px 28px' : '10px 22px',
                  borderRadius: isHookBanner ? 17 : 999,
                  background: theme.palette.surfaceBg,
                }}
              >
                <div
                  style={{
                    fontFamily: isHookBanner
                      ? theme.typography.displayFont
                      : theme.typography.captionFont,
                    fontSize: isHookBanner ? (isVertical ? 36 : 32) : 24,
                    fontWeight: 900,
                    textTransform: isHookBanner ? 'uppercase' : 'none',
                    color: isHookBanner ? theme.palette.baseText : theme.palette.accentPrimary,
                    letterSpacing: isHookBanner ? '0.02em' : '-0.01em',
                    textAlign: callout.position === 'top-left' ? 'left' : 'center',
                    lineHeight: 1.15,
                    textShadow: `0 2px 10px ${theme.palette.strokeColor}`,
                  }}
                >
                  {callout.text}
                </div>
                {callout.subtitle && (
                  <div
                    style={{
                      marginTop: 6,
                      fontFamily: theme.typography.captionFont,
                      fontSize: 20,
                      fontWeight: 700,
                      textAlign: callout.position === 'top-left' ? 'left' : 'center',
                      color: theme.palette.accentPrimary,
                    }}
                  >
                    {callout.subtitle}
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })}
    </AbsoluteFill>
  );
};
