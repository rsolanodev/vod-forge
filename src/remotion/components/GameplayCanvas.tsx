import React from 'react';
import { AbsoluteFill, OffthreadVideo, Sequence, useVideoConfig } from 'remotion';
import type { NormalizedBoundingBox, TimelineSegment } from '../../shared/index.js';
import { useVideoSource } from './VideoSourceContext.js';

interface StreamSliceProps {
  src: string;
  segments: TimelineSegment[];
  cropBox?: NormalizedBoundingBox;
  /** Optional scale/transform applied on top of crop */
  transform?: string;
  style?: React.CSSProperties;
  namePrefix?: string;
}

/**
 * Renders a cropped or full-frame video stream cleanly mapped onto a container
 * without letterboxing, supporting both single_track region crops and multi_track streams.
 */
export const CroppedStreamLayer: React.FC<StreamSliceProps> = ({
  src,
  segments,
  cropBox,
  transform,
  style,
  namePrefix = 'Video',
}) => {
  const { fps } = useVideoConfig();

  const innerVideoStyle: React.CSSProperties = cropBox
    ? {
        position: 'absolute',
        width: `${(100 / cropBox.width).toFixed(4)}%`,
        height: `${(100 / cropBox.height).toFixed(4)}%`,
        left: `${((-cropBox.x / cropBox.width) * 100).toFixed(4)}%`,
        top: `${((-cropBox.y / cropBox.height) * 100).toFixed(4)}%`,
        maxWidth: 'none',
        maxHeight: 'none',
        objectFit: 'fill',
      }
    : {
        width: '100%',
        height: '100%',
        objectFit: 'cover',
      };

  return (
    <AbsoluteFill
      style={{
        overflow: 'hidden',
        backgroundColor: '#090b10',
        ...style,
      }}
    >
      <div
        style={{
          position: 'relative',
          width: '100%',
          height: '100%',
          transform,
          transformOrigin: 'center center',
          willChange: 'transform',
        }}
      >
        {segments.map((seg) => {
          const from = Math.round(seg.outputStartSec * fps);
          const durationInFrames = Math.max(
            1,
            Math.round(seg.outputEndSec * fps) - from,
          );
          const startFrom = Math.round(seg.sourceStartSec * fps);
          const endAt = Math.max(startFrom + 1, Math.round(seg.sourceEndSec * fps));

          return (
            <Sequence
              key={`${namePrefix}-${seg.id}`}
              from={from}
              durationInFrames={durationInFrames}
              name={`${namePrefix} ${seg.id}`}
            >
              <OffthreadVideo
                src={src}
                muted
                startFrom={startFrom}
                endAt={endAt}
                style={innerVideoStyle}
              />
            </Sequence>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};

export interface GameplayCanvasProps {
  segments: TimelineSegment[];
  /** When true, reframes to the configured gameplayActionBox (used in 9:16 vertical Shorts) */
  verticalReframe?: boolean;
  transform?: string;
  style?: React.CSSProperties;
}

/**
 * Abstract GameplayCanvas (<GameplayLayer />) consuming VideoSourceAdapter.
 * Works identically for single_track and multi_track recordings.
 */
export const GameplayCanvas: React.FC<GameplayCanvasProps> = ({
  segments,
  verticalReframe = false,
  transform,
  style,
}) => {
  const { adapter, resolveSrc } = useVideoSource();
  const gameplayStream = adapter.getGameplayStream();
  const cropBox = verticalReframe ? adapter.getGameplayActionBox() : gameplayStream.cropBox;

  return (
    <CroppedStreamLayer
      src={resolveSrc(gameplayStream.src)}
      segments={segments}
      cropBox={cropBox}
      transform={transform}
      style={style}
      namePrefix="Gameplay"
    />
  );
};

export const GameplayLayer = GameplayCanvas;
