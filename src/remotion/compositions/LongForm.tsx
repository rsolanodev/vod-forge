import React from 'react';
import { AbsoluteFill } from 'remotion';
import { z } from 'zod';
import {
  CaptionStylePresetSchema,
  EditPlanSchema,
  ThemeIdSchema,
} from '../../shared/index.js';
import { BackgroundMusicDucking } from '../components/BackgroundMusicDucking.js';
import { CalloutOverlay } from '../components/CalloutOverlay.js';
import { DynamicCaptions } from '../components/DynamicCaptions.js';
import { SmartCamera } from '../components/SmartCamera.js';
import { SoundEffectsLayer } from '../components/SoundEffectsLayer.js';
import { VideoSourceProvider } from '../components/VideoSourceContext.js';
import { VoiceAudioLayer } from '../components/VoiceAudioLayer.js';
import { resolveThemePreset, ThemeProvider } from '../themes/index.js';

export const LongFormPropsSchema = z.object({
  plan: EditPlanSchema,
  /** Optional theme preset override in Remotion Studio / CLI */
  themeOverride: ThemeIdSchema.optional(),
  /** Override whether captions are rendered on 16:9 LongForm */
  enableCaptionsOverride: z.boolean().optional(),
  /** Optional caption preset override */
  captionStyleOverride: CaptionStylePresetSchema.optional(),
});

export type LongFormProps = z.infer<typeof LongFormPropsSchema>;

/**
 * 16:9 (1920x1080) LongForm Composition.
 * Completely decoupled from single_track vs multi_track details via <VideoSourceProvider>
 * and from visual brand styling via <ThemeProvider>.
 */
export const LongForm: React.FC<LongFormProps> = ({
  plan,
  themeOverride,
  enableCaptionsOverride,
  captionStyleOverride,
}) => {
  const { longForm, audioMix, source } = plan;
  const activeTheme = themeOverride ? resolveThemePreset(themeOverride) : plan.theme;
  const isPlaceholder = plan.projectId === 'vod-forge-placeholder';
  const showCaptions = enableCaptionsOverride ?? longForm.enableCaptions;
  const captionStyle = captionStyleOverride ?? longForm.captionStyle;

  return (
    <ThemeProvider theme={activeTheme}>
      <VideoSourceProvider source={source}>
        <AbsoluteFill style={{ backgroundColor: activeTheme.palette.strokeColor }}>
          {isPlaceholder ? (
            <AbsoluteFill
              style={{
                background: `linear-gradient(${activeTheme.palette.gradientAngleDeg}deg, ${activeTheme.palette.gradientStart}, ${activeTheme.palette.gradientMid}, ${activeTheme.palette.gradientEnd})`,
                justifyContent: 'center',
                alignItems: 'center',
                color: activeTheme.palette.baseText,
                fontFamily: activeTheme.typography.displayFont,
              }}
            >
              <div style={{ fontSize: 44, fontWeight: 900 }}>vod-forge Studio Ready</div>
              <div style={{ marginTop: 14, fontSize: 24, color: activeTheme.palette.accentPrimary }}>
                Generate a real edit plan with: npm run setup:demo &amp;&amp; npm run analyze
              </div>
            </AbsoluteFill>
          ) : (
            <>
              <SmartCamera
                segments={longForm.segments}
                cameraCues={longForm.cameraCues}
              />

              <VoiceAudioLayer segments={longForm.segments} audioMix={audioMix} />

              <BackgroundMusicDucking
                musicTrack={audioMix.musicTrack}
                speechIntervals={longForm.speechIntervals}
              />

              <SoundEffectsLayer cues={longForm.sfxCues} />
            </>
          )}

          <CalloutOverlay callouts={longForm.callouts} isVertical={false} />

          {showCaptions && longForm.captionChunks.length > 0 && (
            <DynamicCaptions
              chunks={longForm.captionChunks}
              stylePreset={captionStyle}
              layoutMode="bottom-bar"
            />
          )}
        </AbsoluteFill>
      </VideoSourceProvider>
    </ThemeProvider>
  );
};
