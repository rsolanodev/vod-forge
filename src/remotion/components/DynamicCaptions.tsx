import React from 'react';
import { AbsoluteFill, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import type {
  CaptionChunk,
  CaptionStylePreset,
  SafeZoneProfile,
} from '../../shared/index.js';
import { SPRING_CONFIGS } from '../utils/motion.js';
import { getSafeZoneRect } from '../utils/safe-zones.js';

interface CaptionTheme {
  fontFamily: string;
  fontSize: number;
  fontWeight: number;
  baseColor: string;
  activeColor: string;
  emphasisColor: string;
  strokeColor: string;
  strokeWidthPx: number;
  activeBg?: string;
  uppercase: boolean;
}

const CAPTION_THEMES: Record<CaptionStylePreset, CaptionTheme> = {
  'viral-pop': {
    fontFamily: '"Montserrat", "Inter", system-ui, -apple-system, sans-serif',
    fontSize: 64,
    fontWeight: 900,
    baseColor: '#FFFFFF',
    activeColor: '#FACC15',
    emphasisColor: '#38BDF8',
    strokeColor: '#09090B',
    strokeWidthPx: 10,
    uppercase: true,
  },
  'clean-neon': {
    fontFamily: '"Inter", "Segoe UI", system-ui, sans-serif',
    fontSize: 58,
    fontWeight: 800,
    baseColor: '#F8FAFC',
    activeColor: '#22D3EE',
    emphasisColor: '#F472B6',
    strokeColor: '#020617',
    strokeWidthPx: 8,
    activeBg: 'rgba(15, 23, 42, 0.72)',
    uppercase: false,
  },
  'minimal-bold': {
    fontFamily: '"Inter", "Segoe UI", system-ui, sans-serif',
    fontSize: 48,
    fontWeight: 800,
    baseColor: '#FFFFFF',
    activeColor: '#A3E635',
    emphasisColor: '#FBBF24',
    strokeColor: '#000000',
    strokeWidthPx: 6,
    activeBg: 'rgba(0, 0, 0, 0.58)',
    uppercase: false,
  },
};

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
 * Word-level synchronized captions:
 * - Displays 2-4 words per chunk
 * - Highlights the active word with color shift + spring micro-pop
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
  const currentSec = frame / fps;
  const theme = CAPTION_THEMES[stylePreset];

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

  // For 9:16 split-stack, sit cleanly in the lower safe-zone band (above platform description UI)
  const containerStyle: React.CSSProperties =
    layoutMode === 'vertical-safe'
      ? {
          position: 'absolute',
          left: safeZone.left,
          width: safeZone.safeWidth,
          bottom: safeZone.bottom + 42,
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
            border: '3px dashed rgba(34, 211, 238, 0.75)',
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
              gap: '12px 16px',
              padding: theme.activeBg ? '12px 24px' : '4px 12px',
              borderRadius: 20,
              backgroundColor: theme.activeBg ?? 'transparent',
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
                    to: 1.13,
                  })
                : 1;

              const color = isCurrentWord
                ? w.isEmphasis
                  ? theme.emphasisColor
                  : theme.activeColor
                : w.isEmphasis
                  ? '#FEF08A'
                  : theme.baseColor;

              const displayWord = theme.uppercase ? w.word.toUpperCase() : w.word;

              return (
                <span
                  key={`${activeChunk.id}-w-${idx}`}
                  style={{
                    display: 'inline-block',
                    fontFamily: theme.fontFamily,
                    fontSize: layoutMode === 'bottom-bar' ? Math.round(theme.fontSize * 0.85) : theme.fontSize,
                    fontWeight: theme.fontWeight,
                    lineHeight: 1.12,
                    letterSpacing: '-0.02em',
                    color,
                    transform: `scale(${wordPop.toFixed(4)})`,
                    WebkitTextStroke: `${theme.strokeWidthPx}px ${theme.strokeColor}`,
                    paintOrder: 'stroke fill',
                    textShadow:
                      '0 6px 18px rgba(0, 0, 0, 0.88), 0 2px 4px rgba(0, 0, 0, 0.95)',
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
