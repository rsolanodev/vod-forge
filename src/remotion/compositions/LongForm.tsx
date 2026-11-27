import React from 'react';
import { AbsoluteFill } from 'remotion';
import { z } from 'zod';
import { CaptionStylePresetSchema, EditPlanSchema } from '../../shared/index.js';
import { BackgroundMusicDucking } from '../components/BackgroundMusicDucking.js';
import { CalloutOverlay } from '../components/CalloutOverlay.js';
import { DynamicCaptions } from '../components/DynamicCaptions.js';
import { SmartCamera } from '../components/SmartCamera.js';
import { SoundEffectsLayer } from '../components/SoundEffectsLayer.js';
import { VideoSourceProvider } from '../components/VideoSourceContext.js';
import { VoiceAudioLayer } from '../components/VoiceAudioLayer.js';

export const LongFormPropsSchema = z.object({
  plan: EditPlanSchema,
  /** Override whether captions are rendered on 16:9 LongForm */
  enableCaptionsOverride: z.boolean().optional(),
  /** Optional caption preset override */
  captionStyleOverride: CaptionStylePresetSchema.optional(),
});

export type LongFormProps = z.infer<typeof LongFormPropsSchema>;

/**
 * 16:9 (1920x1080) LongForm Composition.
 * Completely decoupled from single_track vs multi_track details via <VideoSourceProvider>
 * and <SmartCamera />.
 */
export const LongForm: React.FC<LongFormProps> = ({
  plan,
  enableCaptionsOverride,
  captionStyleOverride,
}) => {
  const { longForm, audioMix, source } = plan;
  const isPlaceholder = plan.projectId === 'vod-forge-placeholder';
  const showCaptions = enableCaptionsOverride ?? longForm.enableCaptions;
  const captionStyle = captionStyleOverride ?? longForm.captionStyle;

  return (
    <VideoSourceProvider source={source}>
      <AbsoluteFill style={{ backgroundColor: '#07090d' }}>
        {isPlaceholder ? (
          <AbsoluteFill
            style={{
              background:
                'radial-gradient(circle at 30% 25%, #1e293b 0%, #090d16 65%, #020617 100%)',
              justifyContent: 'center',
              alignItems: 'center',
              color: '#e2e8f0',
              fontFamily: 'system-ui, sans-serif',
            }}
          >
            <div style={{ fontSize: 44, fontWeight: 800 }}>vod-forge Studio Ready</div>
            <div style={{ marginTop: 14, fontSize: 24, color: '#94a3b8' }}>
              Generate a real edit plan with: npm run setup:demo &amp;&amp; npm run analyze
            </div>
          </AbsoluteFill>
        ) : (
          <>
            {/* Visual Layer: Gameplay + Moderated Camera Zooms / Multi-track Facecam */}
            <SmartCamera
              segments={longForm.segments}
              cameraCues={longForm.cameraCues}
            />

            {/* Voice Audio with J-Cuts & L-Cuts + LUFS normalization */}
            <VoiceAudioLayer segments={longForm.segments} audioMix={audioMix} />

            {/* Background Music with smooth Auto-Ducking */}
            <BackgroundMusicDucking
              musicTrack={audioMix.musicTrack}
              speechIntervals={longForm.speechIntervals}
            />

            {/* Contextual SFX Layer */}
            <SoundEffectsLayer cues={longForm.sfxCues} />
          </>
        )}

        {/* Graphic Callouts */}
        <CalloutOverlay callouts={longForm.callouts} isVertical={false} />

        {/* Optional LongForm Captions */}
        {showCaptions && longForm.captionChunks.length > 0 && (
          <DynamicCaptions
            chunks={longForm.captionChunks}
            stylePreset={captionStyle}
            layoutMode="bottom-bar"
          />
        )}
      </AbsoluteFill>
    </VideoSourceProvider>
  );
};
