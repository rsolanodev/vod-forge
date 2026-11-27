import React from 'react';
import { Audio, useVideoConfig } from 'remotion';
import type { MusicTrackConfig, SpeechInterval } from '../../shared/index.js';
import { evaluateDuckingVolume } from '../utils/motion.js';
import { resolveMediaSrc } from './VideoSourceContext.js';

export interface BackgroundMusicDuckingProps {
  musicTrack: MusicTrackConfig | null;
  speechIntervals: SpeechInterval[];
}

/**
 * Loops background music seamlessly and applies smooth frame-accurate auto-ducking:
 * attenuates volume whenever the creator speaks (attackMs) and gradually recovers
 * during pauses and transitions (releaseMs).
 */
export const BackgroundMusicDucking: React.FC<BackgroundMusicDuckingProps> = ({
  musicTrack,
  speechIntervals,
}) => {
  const { fps, durationInFrames } = useVideoConfig();

  if (!musicTrack) {
    return null;
  }

  const totalDurationSec = durationInFrames / fps;

  return (
    <Audio
      src={resolveMediaSrc(musicTrack.src)}
      loop
      volume={(frame) => {
        const timeSec = frame / fps;
        return evaluateDuckingVolume(timeSec, totalDurationSec, musicTrack, speechIntervals);
      }}
    />
  );
};
