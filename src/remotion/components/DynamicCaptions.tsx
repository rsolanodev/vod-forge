import React from 'react';
import { AbsoluteFill, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import type {
  CaptionChunk,
  CaptionStylePreset,
  SafeZoneProfile,
} from '../../shared/index.js';
import { useTheme } from '../themes/index.js';
import { SPRING_CONFIGS } from '../utils/motion.js';
import { getSafeZoneRect } from '../utils/safe-zones.js';

export interface DynamicCaptionsProps {
  chunks: CaptionChunk[];
  stylePreset: CaptionStylePreset;
  safeZoneProfile?: SafeZoneProfile;
  /** Vertical placement mode: 'vertical-safe' for 9:16 Shorts, 'bottom-bar' for 16:9 LongForm */
  layoutMode?: 'vertical-safe' | 'bottom-bar';
  /** Debug helper to visualize platform UI safe-zone margins in Remotion Studio */
  showSafeZoneGuides?: boolean;
}

/**
 * Word-level synchronized captions driven by the injected ThemeConfig:
 * - Displays 2-4 words per chunk
 * - Highlights active words with theme accentPrimary / accentSecondary + spring micro-pop
 * - Strictly respects YouTube Shorts / TikTok / Instagram Reels safe zones
 */
export const DynamicCaptions: React.FC<DynamicCaptionsProps> = ({
  chunks,
  stylePreset,
  safeZoneProfile = 'universal',
  layoutMode = 'vertical-safe',
  showSafeZoneGuides = false,
}) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const theme = useTheme();
  const currentSec = frame / fps;

  const activeChunk = chunks.find(
    (c) => currentSec >= c.startSec && currentSec <= c.endSec + 0.08,
  );

  const safeZone =
    layoutMode === 'vertical-safe'
      ? getSafeZoneRect(safeZoneProfile, width, height)
      : {
          top: 64,
          bottom: 72,
          left: 140,
          right: 140,
          safeWidth: width - 280,
          safeHeight: height - 136,
          centerX: width / 2,
          centerY: height / 2,
        };

  const chunkEnterScale = activeChunk
    ? spring({
        frame: Math.max(0, frame - Math.round(activeChunk.startSec * fps)),
        fps,
        config: SPRING_CONFIGS.captionPop,
        from: 0.9,
        to: 1,
      })
    : 1;

  // Derive style tweaks from captionStyle preset while honoring theme palette tokens
  const useBackdrop =
    theme.decorations.captionBackdrop ??
    (stylePreset === 'clean-neon'
      ? theme.palette.surfaceBg
      : stylePreset === 'minimal-bold'
        ? 'rgba(0, 0, 0, 0.56)'
        : null);

  const uppercase =
    stylePreset === 'viral-pop' ? true : theme.typography.captionUppercase;
  const baseFontSize =
    layoutMode === 'bottom-bar'
      ? Math.round(theme.typography.captionSizePx * 0.8)
      : theme.typography.captionSizePx;

  const containerStyle: React.CSSProperties =
    layoutMode === 'vertical-safe'
      ? {
          position: 'absolute',
          left: safeZone.left,
          width: safeZone.safeWidth,
          bottom: safeZone.bottom + 36,
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          pointerEvents: 'none',
        }
      : {
          position: 'absolute',
          left: safeZone.left,
          width: safeZone.safeWidth,
          bottom: safeZone.bottom,
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          pointerEvents: 'none',
        };

  return (
    <AbsoluteFill style={{ pointerEvents: 'none' }}>
      {showSafeZoneGuides && layoutMode === 'vertical-safe' && (
        <div
          style={{
            position: 'absolute',
            top: safeZone.top,
            left: safeZone.left,
            width: safeZone.safeWidth,
            height: safeZone.safeHeight,
            border: `3px dashed ${theme.palette.accentPrimary}`,
            boxSizing: 'border-box',
          }}
        />
      )}

      {activeChunk && (
        <div style={containerStyle}>
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'center',
              alignItems: 'center',
              gap: '14px 24px',
              padding: useBackdrop ? '14px 26px' : '4px 12px',
              borderRadius: 20,
              backgroundColor: useBackdrop ?? 'transparent',
              border:
                useBackdrop && theme.decorations.frameGlow
                  ? `2px solid ${theme.palette.surfaceBorder}`
                  : undefined,
              boxShadow:
                useBackdrop && theme.decorations.frameGlow
                  ? `0 10px 30px rgba(0,0,0,0.6), 0 0 22px ${theme.palette.glowColor}`
                  : undefined,
              transform: `scale(${chunkEnterScale.toFixed(4)})`,
              textAlign: 'center',
            }}
          >
            {activeChunk.words.map((w, idx) => {
              const isCurrentWord =
                currentSec >= w.startSec - 0.02 && currentSec <= w.endSec + 0.04;
              const wordPop = isCurrentWord
                ? spring({
                    frame: Math.max(0, frame - Math.round(w.startSec * fps)),
                    fps,
                    config: SPRING_CONFIGS.captionPop,
                    from: 1,
                    to: 1.09,
                  })
                : 1;

              const color = isCurrentWord
                ? w.isEmphasis
                  ? theme.palette.accentSecondary
                  : theme.palette.accentPrimary
                : w.isEmphasis
                  ? theme.palette.accentPrimary
                  : theme.palette.baseText;

              const displayWord = uppercase ? w.word.toUpperCase() : w.word;
              const activeGlow =
                isCurrentWord && theme.decorations.frameGlow
                  ? `, 0 0 20px ${w.isEmphasis ? theme.palette.glowColor : theme.palette.accentPrimary}`
                  : '';

              return (
                <span
                  key={`${activeChunk.id}-w-${idx}`}
                  style={{
                    display: 'inline-block',
                    fontFamily: theme.typography.captionFont,
                    fontSize: baseFontSize,
                    fontWeight: theme.typography.captionWeight,
                    lineHeight: 1.12,
                    letterSpacing: '-0.02em',
                    color,
                    transform: `scale(${wordPop.toFixed(4)})`,
                    WebkitTextStroke: `${theme.typography.captionStrokePx}px ${theme.palette.strokeColor}`,
                    paintOrder: 'stroke fill',
                    textShadow: `0 6px 18px rgba(0, 0, 0, 0.9), 0 2px 4px ${theme.palette.strokeColor}${activeGlow}`,
                  }}
                >
                  {displayWord}
                </span>
              );
            })}
          </div>
        </div>
      )}
    </AbsoluteFill>
  );
};
