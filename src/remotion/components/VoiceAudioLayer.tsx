import React from 'react';
import { AbsoluteFill, Audio, interpolate, Sequence, useVideoConfig } from 'remotion';
import type { AudioMixPlan, TimelineSegment } from '../../shared/index.js';
import { dbToLinearGain } from '../utils/motion.js';
import { useVideoSource } from './VideoSourceContext.js';

interface VoiceAudioLayerProps {
  segments: TimelineSegment[];
  audioMix: AudioMixPlan;
}

/**
 * Renders the voice (and optional isolated game audio) across kept timeline segments,
 * implementing genuine J-Cuts (audio leading visual cuts) and L-Cuts (audio trailing visual cuts)
 * with smooth micro-fades to eliminate digital clicks.
 */
export const VoiceAudioLayer: React.FC<VoiceAudioLayerProps> = ({ segments, audioMix }) => {
  const { fps } = useVideoConfig();
  const { adapter, resolveSrc } = useVideoSource();
  const audioStreams = adapter.getAudioStreams();
  const voiceSrc = resolveSrc(audioStreams.voiceSrc);
  const gameAudioSrc = audioStreams.gameAudioSrc ? resolveSrc(audioStreams.gameAudioSrc) : null;

  // Software gain fallback if audio was not pre-normalized by FFmpeg
  const voiceGainMultiplier = audioMix.voicePreNormalized
    ? 1
    : Math.min(2.5, dbToLinearGain(audioMix.voiceGainDb));

  return (
    <AbsoluteFill>
      {segments.map((seg, idx) => {
        const jCutFrames = Math.round(seg.jCutSec * fps);
        const lCutFrames = Math.round(seg.lCutSec * fps);

        const baseOutStartFrame = Math.round(seg.outputStartSec * fps);
        const baseOutEndFrame = Math.round(seg.outputEndSec * fps);
        const seqFrom = Math.max(0, baseOutStartFrame - jCutFrames);
        const effectiveLeadFrames = baseOutStartFrame - seqFrom;

        const baseSrcStartFrame = Math.round(seg.sourceStartSec * fps);
        const trimStartFrame = Math.max(0, baseSrcStartFrame - effectiveLeadFrames);
        const seqDuration = Math.max(
          1,
          baseOutEndFrame - baseOutStartFrame + effectiveLeadFrames + lCutFrames,
        );
        const trimEndFrame = trimStartFrame + seqDuration;

        const fadeInFrames = Math.max(2, idx === 0 ? 3 : Math.min(8, effectiveLeadFrames || 3));
        const fadeOutFrames = Math.max(2, Math.min(8, lCutFrames || 3));

        return (
          <React.Fragment key={`audio-${seg.id}`}>
            <Sequence from={seqFrom} durationInFrames={seqDuration} name={`Voice ${seg.id}`}>
              <Audio
                src={voiceSrc}
                startFrom={trimStartFrame}
                endAt={trimEndFrame}
                volume={(f) => {
                  const fadeIn = interpolate(f, [0, fadeInFrames], [0, 1], {
                    extrapolateLeft: 'clamp',
                    extrapolateRight: 'clamp',
                  });
                  const fadeOut = interpolate(
                    f,
                    [Math.max(0, seqDuration - fadeOutFrames), seqDuration],
                    [1, 0],
                    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' },
                  );
                  return Math.min(1, voiceGainMultiplier * fadeIn * fadeOut);
                }}
              />
            </Sequence>

            {gameAudioSrc && (
              <Sequence
                from={baseOutStartFrame}
                durationInFrames={Math.max(1, baseOutEndFrame - baseOutStartFrame)}
                name={`GameAudio ${seg.id}`}
              >
                <Audio
                  src={gameAudioSrc}
                  startFrom={baseSrcStartFrame}
                  endAt={Math.round(seg.sourceEndSec * fps)}
                  volume={0.42}
                />
              </Sequence>
            )}
          </React.Fragment>
        );
      })}
    </AbsoluteFill>
  );
};
