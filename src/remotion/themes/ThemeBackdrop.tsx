import React from 'react';
import { AbsoluteFill } from 'remotion';
import { useTheme } from './index.js';

/**
 * Stylized vector palm-tree silhouettes placed subtly in lower/upper corners
 * for retro Miami / Vice City themes without obstructing gameplay or captions.
 */
const PalmSilhouette: React.FC<{
  style: React.CSSProperties;
  flipX?: boolean;
  color: string;
}> = ({ style, flipX = false, color }) => (
  <svg
    viewBox="0 0 260 280"
    fill="none"
    style={{
      position: 'absolute',
      pointerEvents: 'none',
      transform: flipX ? 'scaleX(-1)' : undefined,
      ...style,
    }}
  >
    {/* Curved trunk */}
    <path
      d="M52 280 C66 220 82 165 112 106 L124 112 C98 168 85 222 76 280 Z"
      fill={color}
    />
    {/* Fronds radiating from crown (118, 106) */}
    <path
      d="M118 106 C84 74 36 74 8 96 C46 92 84 96 112 114 Z"
      fill={color}
    />
    <path
      d="M118 106 C92 60 54 34 18 32 C56 50 86 72 114 110 Z"
      fill={color}
    />
    <path
      d="M118 106 C116 56 102 22 78 6 C100 32 112 66 116 108 Z"
      fill={color}
    />
    <path
      d="M118 106 C148 58 188 38 232 42 C192 54 156 76 122 110 Z"
      fill={color}
    />
    <path
      d="M118 106 C166 78 214 82 252 108 C210 98 166 96 122 114 Z"
      fill={color}
    />
    <path
      d="M118 106 C158 110 198 132 224 168 C190 144 156 126 120 116 Z"
      fill={color}
    />
  </svg>
);

/**
 * Renders the theme's signature diagonal background gradient and optional
 * atmospheric decorations (palm silhouettes, tactical grid, or radial spotlight).
 */
export const ThemeBackdrop: React.FC<{ children?: React.ReactNode }> = ({ children }) => {
  const theme = useTheme();
  const { palette, decorations } = theme;

  const bgGradient = `linear-gradient(${palette.gradientAngleDeg}deg, ${palette.gradientStart} 0%, ${palette.gradientMid} 52%, ${palette.gradientEnd} 100%)`;

  return (
    <AbsoluteFill style={{ background: bgGradient }}>
      {decorations.backgroundAtmosphere === 'subtle-grid' && (
        <AbsoluteFill
          style={{
            backgroundImage:
              'linear-gradient(rgba(255,255,255,0.05) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.05) 1px, transparent 1px)',
            backgroundSize: '48px 48px',
            pointerEvents: 'none',
          }}
        />
      )}

      {decorations.backgroundAtmosphere === 'radial-spotlight' && (
        <AbsoluteFill
          style={{
            background:
              'radial-gradient(circle at 50% 25%, rgba(255,255,255,0.09) 0%, rgba(0,0,0,0) 60%)',
            pointerEvents: 'none',
          }}
        />
      )}

      {children}

      {/* Atmospheric corner silhouettes rendered delicately over background/edges */}
      {decorations.backgroundAtmosphere === 'palm-silhouettes' && (
        <AbsoluteFill style={{ pointerEvents: 'none', overflow: 'hidden' }}>
          <PalmSilhouette
            color="rgba(18, 4, 34, 0.34)"
            style={{ bottom: -16, left: -24, width: 290, height: 310 }}
          />
          <PalmSilhouette
            color="rgba(18, 4, 34, 0.32)"
            flipX
            style={{ bottom: -12, right: -26, width: 280, height: 300 }}
          />
          <PalmSilhouette
            color="rgba(18, 4, 34, 0.22)"
            flipX
            style={{ top: -32, right: -40, width: 210, height: 225, opacity: 0.7 }}
          />
        </AbsoluteFill>
      )}
    </AbsoluteFill>
  );
};
