import type { SafeZoneProfile } from '../../shared/index.js';

export interface SafeZoneMargins {
  /** Top inset in pixels (avoids status bar, Shorts/Reels header tabs) */
  top: number;
  /** Bottom inset in pixels (avoids channel name, description, audio pill) */
  bottom: number;
  /** Left inset in pixels */
  left: number;
  /** Right inset in pixels (avoids Like, Comment, Share, Remix buttons) */
  right: number;
}

export interface SafeZoneRect extends SafeZoneMargins {
  safeWidth: number;
  safeHeight: number;
  centerX: number;
  centerY: number;
}

/**
 * Calibrated safe-zone margins for 1080x1920 vertical platforms.
 * Reference dimensions: 1080x1920; scaled proportionally for other resolutions.
 */
const BASE_MARGINS_1080X1920: Record<SafeZoneProfile, SafeZoneMargins> = {
  youtube_shorts: {
    top: 210,
    bottom: 430,
    left: 64,
    right: 170,
  },
  tiktok: {
    top: 230,
    bottom: 460,
    left: 64,
    right: 185,
  },
  instagram_reels: {
    top: 220,
    bottom: 440,
    left: 64,
    right: 165,
  },
  // Union of the strictest margins across YouTube Shorts, TikTok, and Instagram Reels
  universal: {
    top: 235,
    bottom: 465,
    left: 68,
    right: 185,
  },
};

export function getSafeZoneRect(
  profile: SafeZoneProfile,
  width = 1080,
  height = 1920,
): SafeZoneRect {
  const base = BASE_MARGINS_1080X1920[profile];
  const scaleX = width / 1080;
  const scaleY = height / 1920;

  const top = Math.round(base.top * scaleY);
  const bottom = Math.round(base.bottom * scaleY);
  const left = Math.round(base.left * scaleX);
  const right = Math.round(base.right * scaleX);

  const safeWidth = Math.max(100, width - left - right);
  const safeHeight = Math.max(100, height - top - bottom);

  return {
    top,
    bottom,
    left,
    right,
    safeWidth,
    safeHeight,
    centerX: left + safeWidth / 2,
    centerY: top + safeHeight / 2,
  };
}
