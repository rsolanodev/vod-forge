import React from 'react';
import { AbsoluteFill } from 'remotion';
import { z } from 'zod';
import {
  CaptionStylePresetSchema,
  EditPlanSchema,
  SafeZoneProfileSchema,
  ShortTemplateSchema,
  ThemeIdSchema,
} from '../../shared/index.js';
import { BackgroundMusicDucking } from '../components/BackgroundMusicDucking.js';
import { CalloutOverlay } from '../components/CalloutOverlay.js';
import { DynamicCaptions } from '../components/DynamicCaptions.js';
import { SmartCameraShort } from '../components/SmartCamera.js';
import { SoundEffectsLayer } from '../components/SoundEffectsLayer.js';
import { VideoSourceProvider } from '../components/VideoSourceContext.js';
import { VoiceAudioLayer } from '../components/VoiceAudioLayer.js';
import { resolveThemePreset, ThemeProvider } from '../themes/index.js';

export const ShortFormPropsSchema = z.object({
  plan: EditPlanSchema,
  /** Index of the extracted highlight in `plan.shorts` (0-based) */
  shortIndex: z.number().int().min(0).default(0),
  /** Optional theme preset override in Remotion Studio / CLI */
  themeOverride: ThemeIdSchema.optional(),
  /** Optional override for visual layout template in Studio/CLI */
  templateOverride: ShortTemplateSchema.optional(),
  /** Optional override for caption typography preset */
  captionStyleOverride: CaptionStylePresetSchema.optional(),
  /** Optional override for platform safe zone */
  safeZoneOverride: SafeZoneProfileSchema.optional(),
  /** Show platform safe-zone bounding rectangle for visual QA in Studio */
  showSafeZoneGuides: z.boolean().default(false),
});

export type ShortFormProps = z.infer<typeof ShortFormPropsSchema>;

/**
 * 9:16 (1080x1920) Vertical ShortForm Composition optimized for
 * YouTube Shorts, TikTok, and Instagram Reels.
 * Supports decoupled injectable themes (`vice-city`, `minimal-dark`, `high-energy`, or custom).
 */
export const ShortForm: React.FC<ShortFormProps> = ({
  plan,
  shortIndex,
  themeOverride,
  templateOverride,
  captionStyleOverride,
  safeZoneOverride,
  showSafeZoneGuides,
}) => {
  const shortPlan = plan.shorts[shortIndex] ?? plan.shorts[0];
  const activeTheme = themeOverride ? resolveThemePreset(themeOverride) : plan.theme;
  const isPlaceholder = plan.projectId === 'vod-forge-placeholder' || !shortPlan;

  if (isPlaceholder) {
    return (
      <AbsoluteFill
        style={{
          background: `linear-gradient(${activeTheme.palette.gradientAngleDeg}deg, ${activeTheme.palette.gradientStart}, ${activeTheme.palette.gradientMid}, ${activeTheme.palette.gradientEnd})`,
          justifyContent: 'center',
          alignItems: 'center',
          padding: 80,
          textAlign: 'center',
          color: activeTheme.palette.baseText,
          fontFamily: activeTheme.typography.displayFont,
        }}
      >
        <div style={{ fontSize: 48, fontWeight: 900 }}>vod-forge ShortForm</div>
        <div style={{ marginTop: 20, fontSize: 28, color: activeTheme.palette.accentPrimary }}>
          Run &quot;npm run setup:demo &amp;&amp; npm run analyze&quot; to extract vertical Shorts.
        </div>
      </AbsoluteFill>
    );
  }

  const template = templateOverride ?? shortPlan.template;
  const captionStyle = captionStyleOverride ?? shortPlan.captionStyle;
  const safeZoneProfile = safeZoneOverride ?? shortPlan.safeZoneProfile;
  const vignetteAlpha = activeTheme.decorations.vignetteStrength;

  return (
    <ThemeProvider theme={activeTheme}>
      <VideoSourceProvider source={plan.source}>
        <AbsoluteFill style={{ backgroundColor: activeTheme.palette.strokeColor }}>
          {/* Reframed Vertical Camera + Gameplay Stack with ThemeBackdrop & Dynamic Layout */}
          <SmartCameraShort
            segments={shortPlan.segments}
            cameraCues={shortPlan.cameraCues}
            layoutCues={shortPlan.layoutCues}
            template={template}
          />

          {/* Subtle bottom readability vignette so captions always pop cleanly */}
          <AbsoluteFill
            style={{
              background: `linear-gradient(180deg, rgba(18,4,34,${(vignetteAlpha * 0.45).toFixed(2)}) 0%, rgba(0,0,0,0) 20%, rgba(0,0,0,0) 58%, rgba(18,4,34,${vignetteAlpha.toFixed(2)}) 100%)`,
              pointerEvents: 'none',
            }}
          />

          {/* Voice Audio with J/L-Cuts */}
          <VoiceAudioLayer segments={shortPlan.segments} audioMix={plan.audioMix} />

          {/* Auto-Ducked Background Music */}
          <BackgroundMusicDucking
            musicTrack={plan.audioMix.musicTrack}
            speechIntervals={shortPlan.speechIntervals}
          />

          {/* Contextual SFX */}
          <SoundEffectsLayer cues={shortPlan.sfxCues} />

          {/* Opening Hook & Graphic Callouts inside Safe Zones */}
          <CalloutOverlay
            callouts={shortPlan.callouts}
            safeZoneProfile={safeZoneProfile}
            isVertical
            verticalSeamPct={template === 'split-stack' ? 36 : undefined}
          />

          {/* High-Impact Word-Level Captions inside Platform Safe Zones */}
          <DynamicCaptions
            chunks={shortPlan.captionChunks}
            stylePreset={captionStyle}
            safeZoneProfile={safeZoneProfile}
            layoutMode="vertical-safe"
            showSafeZoneGuides={showSafeZoneGuides}
          />
        </AbsoluteFill>
      </VideoSourceProvider>
    </ThemeProvider>
  );
};
