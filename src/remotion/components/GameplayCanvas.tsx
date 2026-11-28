import React from 'react';
import { AbsoluteFill, OffthreadVideo, Sequence, useVideoConfig } from 'remotion';
import type {
  NormalizedBoundingBox,
  TimelineSegment,
  VideoDimensions,
} from '../../shared/index.js';
import { computeProportionalCropLayout } from '../utils/motion.js';
import { useVideoSource } from './VideoSourceContext.js';

interface StreamSliceProps {
  src: string;
  segments: TimelineSegment[];
  sourceDimensions: VideoDimensions;
  /** Exact rendered container pixel dimensions; defaults to composition width/height */
  containerDimensions?: VideoDimensions;
  cropBox?: NormalizedBoundingBox;
  /** Optional scale/transform applied on top of proportional crop */
  transform?: string;
  style?: React.CSSProperties;
  namePrefix?: string;
}

/**
 * Renders a cropped or full-frame video stream mapped onto a container with strict
 * 1:1 native aspect-ratio preservation (uniform cover scale — NEVER stretches or squishes
 * the image even as container height animates dynamically).
 */
export const CroppedStreamLayer: React.FC<StreamSliceProps> = ({
  src,
  segments,
  sourceDimensions,
  containerDimensions,
  cropBox,
  transform,
  style,
  namePrefix = 'Video',
}) => {
  const { fps, width, height } = useVideoConfig();
  const targetDims: VideoDimensions = containerDimensions ?? { width, height };
  const allowPerSegmentFocus = namePrefix === 'Gameplay';

  const buildVideoStyle = (activeCrop?: NormalizedBoundingBox): React.CSSProperties =>
    activeCrop
      ? (() => {
          const layout = computeProportionalCropLayout(
            sourceDimensions,
            targetDims,
            activeCrop,
          );
          return {
            position: 'absolute',
            width: `${layout.widthPx.toFixed(2)}px`,
            height: `${layout.heightPx.toFixed(2)}px`,
            left: `${layout.leftPx.toFixed(2)}px`,
            top: `${layout.topPx.toFixed(2)}px`,
            maxWidth: 'none',
            maxHeight: 'none',
            objectFit: 'fill',
          };
        })()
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
          const segCrop =
            allowPerSegmentFocus && seg.gameplayFocusBox
              ? seg.gameplayFocusBox
              : cropBox;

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
                style={buildVideoStyle(segCrop)}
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
  /** Exact container dimensions in pixels for proportional cover crop calculations */
  containerDimensions?: VideoDimensions;
  /** When true, reframes to the configured gameplayActionBox (used in 9:16 vertical Shorts) */
  verticalReframe?: boolean;
  transform?: string;
  style?: React.CSSProperties;
}

/**
 * Abstract GameplayCanvas (<GameplayLayer />) consuming VideoSourceAdapter.
 * Works identically for single_track and multi_track recordings with zero aspect distortion.
 */
export const GameplayCanvas: React.FC<GameplayCanvasProps> = ({
  segments,
  containerDimensions,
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
      sourceDimensions={gameplayStream.dimensions}
      containerDimensions={containerDimensions}
      cropBox={cropBox}
      transform={transform}
      style={style}
      namePrefix="Gameplay"
    />
  );
};

export const GameplayLayer = GameplayCanvas;
