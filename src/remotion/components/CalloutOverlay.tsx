import React from 'react';
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import type { Callout, SafeZoneProfile } from '../../shared/index.js';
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
                      ? Math.round((height * verticalSeamPct) / 100) - 36
                      : safe.top + 8,
                  left: safe.left,
                  width: safe.safeWidth,
                  display: 'flex',
                  justifyContent: 'center',
                };

        const isHookBanner = callout.style === 'hook-banner';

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
                padding: isHookBanner ? '14px 28px' : '10px 20px',
                borderRadius: isHookBanner ? 18 : 999,
                background: isHookBanner
                  ? 'linear-gradient(135deg, rgba(15, 23, 42, 0.92), rgba(30, 41, 59, 0.92))'
                  : 'rgba(15, 23, 42, 0.82)',
                border: isHookBanner
                  ? '2px solid rgba(250, 204, 21, 0.85)'
                  : '1.5px solid rgba(255, 255, 255, 0.22)',
                boxShadow: '0 14px 36px rgba(0, 0, 0, 0.45)',
                maxWidth: isVertical ? safe.safeWidth : 680,
              }}
            >
              <div
                style={{
                  fontFamily: '"Inter", "Segoe UI", system-ui, sans-serif',
                  fontSize: isHookBanner ? (isVertical ? 34 : 30) : 24,
                  fontWeight: 800,
                  color: isHookBanner ? '#FACC15' : '#F8FAFC',
                  letterSpacing: '-0.01em',
                  textAlign: callout.position === 'top-left' ? 'left' : 'center',
                  lineHeight: 1.2,
                }}
              >
                {callout.text}
              </div>
              {callout.subtitle && (
                <div
                  style={{
                    marginTop: 4,
                    fontFamily: '"Inter", "Segoe UI", system-ui, sans-serif',
                    fontSize: 18,
                    fontWeight: 500,
                    color: '#CBD5E1',
                  }}
                >
                  {callout.subtitle}
                </div>
              )}
            </div>
          </div>
        );
      })}
    </AbsoluteFill>
  );
};
