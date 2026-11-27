import React from 'react';
import { AbsoluteFill } from 'remotion';
import { z } from 'zod';
import {
  CaptionStylePresetSchema,
  EditPlanSchema,
  SafeZoneProfileSchema,
  ShortTemplateSchema,
} from '../../shared/index.js';
import { BackgroundMusicDucking } from '../components/BackgroundMusicDucking.js';
import { CalloutOverlay } from '../components/CalloutOverlay.js';
import { DynamicCaptions } from '../components/DynamicCaptions.js';
import { SmartCameraShort } from '../components/SmartCamera.js';
import { SoundEffectsLayer } from '../components/SoundEffectsLayer.js';
import { VideoSourceProvider } from '../components/VideoSourceContext.js';
import { VoiceAudioLayer } from '../components/VoiceAudioLayer.js';

export const ShortFormPropsSchema = z.object({
  plan: EditPlanSchema,
  /** Index of the extracted highlight in `plan.shorts` (0-based) */
  shortIndex: z.number().int().min(0).default(0),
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
 */
export const ShortForm: React.FC<ShortFormProps> = ({
  plan,
  shortIndex,
  templateOverride,
  captionStyleOverride,
  safeZoneOverride,
  showSafeZoneGuides,
}) => {
  const shortPlan = plan.shorts[shortIndex] ?? plan.shorts[0];
  const isPlaceholder = plan.projectId === 'vod-forge-placeholder' || !shortPlan;

  if (isPlaceholder) {
    return (
      <AbsoluteFill
        style={{
          background: 'linear-gradient(180deg, #0f172a 0%, #020617 100%)',
          justifyContent: 'center',
          alignItems: 'center',
          padding: 80,
          textAlign: 'center',
          color: '#f8fafc',
          fontFamily: 'system-ui, sans-serif',
        }}
      >
        <div style={{ fontSize: 48, fontWeight: 900 }}>vod-forge ShortForm</div>
        <div style={{ marginTop: 20, fontSize: 28, color: '#94a3b8' }}>
          Run &quot;npm run setup:demo &amp;&amp; npm run analyze&quot; to extract vertical Shorts.
        </div>
      </AbsoluteFill>
    );
  }

  const template = templateOverride ?? shortPlan.template;
  const captionStyle = captionStyleOverride ?? shortPlan.captionStyle;
  const safeZoneProfile = safeZoneOverride ?? shortPlan.safeZoneProfile;

  return (
    <VideoSourceProvider source={plan.source}>
      <AbsoluteFill style={{ backgroundColor: '#06080c' }}>
        {/* Reframed Vertical Camera + Gameplay Stack */}
        <SmartCameraShort
          segments={shortPlan.segments}
          cameraCues={shortPlan.cameraCues}
          template={template}
        />

        {/* Subtle bottom readability vignette so captions always pop cleanly */}
        <AbsoluteFill
          style={{
            background:
              'linear-gradient(180deg, rgba(0,0,0,0.32) 0%, rgba(0,0,0,0) 24%, rgba(0,0,0,0) 58%, rgba(0,0,0,0.62) 100%)',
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
          verticalSeamPct={template === 'split-stack' ? 38 : undefined}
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
  );
};
