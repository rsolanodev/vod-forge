import React from 'react';
import { AbsoluteFill, Audio, interpolate, Sequence, useVideoConfig } from 'remotion';
import type { SfxCue } from '../../shared/index.js';
import { resolveMediaSrc } from './VideoSourceContext.js';

export interface SoundEffectsLayerProps {
  cues: SfxCue[];
}

/**
 * Renders frame-accurate contextual SFX cues (`whoosh`, `pop`, `riser`, `impact`, `notification`)
 * with subtle fade-in/fade-out envelopes to sit naturally inside the mix.
 */
export const SoundEffectsLayer: React.FC<SoundEffectsLayerProps> = ({ cues }) => {
  const { fps } = useVideoConfig();

  return (
    <AbsoluteFill>
      {cues.map((cue) => {
        const fromFrame = Math.max(0, Math.round(cue.timeSec * fps));
        const durationFrames = Math.max(6, Math.round(cue.durationSec * fps));
        const fadeOutStart = Math.max(2, durationFrames - 4);

        return (
          <Sequence
            key={cue.id}
            from={fromFrame}
            durationInFrames={durationFrames}
            name={`SFX ${cue.type} (${cue.id})`}
          >
            <Audio
              src={resolveMediaSrc(cue.src)}
              volume={(localFrame) => {
                const fadeIn = interpolate(localFrame, [0, 2], [0, 1], {
                  extrapolateLeft: 'clamp',
                  extrapolateRight: 'clamp',
                });
                const fadeOut = interpolate(
                  localFrame,
                  [fadeOutStart, durationFrames],
                  [1, 0],
                  { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' },
                );
                return Math.max(0, Math.min(1, cue.volume * fadeIn * fadeOut));
              }}
            />
          </Sequence>
        );
      })}
    </AbsoluteFill>
  );
};
