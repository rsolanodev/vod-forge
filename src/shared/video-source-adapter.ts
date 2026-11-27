import type { NormalizedBoundingBox } from './schemas/config.schema.js';
import type {
  CameraCueKind,
  MediaSource,
  VideoDimensions,
} from './schemas/edit-plan.schema.js';

/**
 * Describes what visual capabilities the active video source supports.
 * Compositions inspect these capabilities through the adapter rather than
 * branching on single-track cropping assumptions directly.
 */
export interface SourceCapabilities {
  readonly mode: MediaSource['mode'];
  /** Can cut to a native full-resolution facecam shot without upscaling crop loss */
  readonly supportsFullscreenFacecam: boolean;
  /** Can animate a standalone Picture-in-Picture facecam independently of gameplay */
  readonly supportsDynamicPip: boolean;
  /** Can render true lossless split-screen from independent gameplay + facecam streams */
  readonly supportsTrueSplitScreen: boolean;
  /** Has isolated microphone and/or game audio tracks */
  readonly hasIsolatedAudioTracks: boolean;
}

export interface LayerStreamDescriptor {
  /** Public-relative video asset path (passed to Remotion staticFile()) */
  readonly src: string;
  /** Native resolution of this stream */
  readonly dimensions: VideoDimensions;
  /**
   * Optional normalized crop rectangle [0, 1] within the stream.
   * Present for single_track crops; undefined when the stream is already dedicated.
   */
  readonly cropBox?: NormalizedBoundingBox;
}

export interface AudioStreamDescriptor {
  readonly voiceSrc: string;
  readonly voiceFromVideo: boolean;
  readonly gameAudioSrc?: string;
}

/**
 * VideoSourceAdapter decouples Remotion compositions (<SmartCamera />, <GameplayCanvas />)
 * from whether the raw material is a single merged stream (`single_track`) or separate
 * gameplay/facecam files (`multi_track`).
 */
export interface VideoSourceAdapter {
  readonly source: MediaSource;
  readonly capabilities: SourceCapabilities;

  /** Returns the stream descriptor for the gameplay canvas */
  getGameplayStream(): LayerStreamDescriptor;

  /** Returns the stream descriptor for the creator facecam layer */
  getFacecamStream(): LayerStreamDescriptor;

  /** Returns the primary audio stream(s) for voice & game audio */
  getAudioStreams(): AudioStreamDescriptor;

  /**
   * Normalized focal point of the creator's facecam within the 16:9 composition.
   * Used for smooth zooms in single_track or PiP emphasis in multi_track.
   */
  getFacecamCenterPoint(): { x: number; y: number };

  /**
   * Normalized default PiP rectangle in 16:9 composition space.
   * In single_track mode, this matches the baked-in webcam region.
   * In multi_track mode, this is the configured floating PiP overlay box.
   */
  getDefaultPipBox(): NormalizedBoundingBox;

  /**
   * Normalized action region of the gameplay used when reframing for 9:16 vertical Shorts.
   */
  getGameplayActionBox(): NormalizedBoundingBox;

  /**
   * Resolves a requested editorial camera cue kind into the highest-quality
   * representation supported by the current source mode.
   * - multi_track executes fullscreen_facecam, pip_emphasized, split_screen natively.
   * - single_track gracefully maps fullscreen_facecam / pip_emphasized to zoom_webcam
   *   with a resolution-safe max zoom cap.
   */
  resolveCameraCueKind(requested: CameraCueKind): CameraCueKind;

  /**
   * Caps a zoom factor to prevent visible pixelation on single-track crops.
   */
  clampZoomScale(requestedScale: number, maxSingleTrackZoom?: number): number;
}

class SingleTrackVideoSourceAdapter implements VideoSourceAdapter {
  readonly capabilities: SourceCapabilities;

  constructor(readonly source: Extract<MediaSource, { mode: 'single_track' }>) {
    this.capabilities = {
      mode: 'single_track',
      supportsFullscreenFacecam: false,
      supportsDynamicPip: false,
      supportsTrueSplitScreen: false,
      hasIsolatedAudioTracks: Boolean(source.normalizedAudioSrc),
    };
  }

  getGameplayStream(): LayerStreamDescriptor {
    return {
      src: this.source.publicSrc,
      dimensions: this.source.dimensions,
    };
  }

  getFacecamStream(): LayerStreamDescriptor {
    return {
      src: this.source.publicSrc,
      dimensions: this.source.dimensions,
      cropBox: this.source.webcamNormalizedBox,
    };
  }

  getAudioStreams(): AudioStreamDescriptor {
    if (this.source.normalizedAudioSrc) {
      return {
        voiceSrc: this.source.normalizedAudioSrc,
        voiceFromVideo: false,
      };
    }
    return {
      voiceSrc: this.source.publicSrc,
      voiceFromVideo: true,
    };
  }

  getFacecamCenterPoint(): { x: number; y: number } {
    const box = this.source.webcamNormalizedBox;
    return {
      x: Math.min(1, Math.max(0, box.x + box.width / 2)),
      y: Math.min(1, Math.max(0, box.y + box.height / 2)),
    };
  }

  getDefaultPipBox(): NormalizedBoundingBox {
    return this.source.webcamNormalizedBox;
  }

  getGameplayActionBox(): NormalizedBoundingBox {
    return this.source.gameplayActionBox;
  }

  resolveCameraCueKind(requested: CameraCueKind): CameraCueKind {
    switch (requested) {
      case 'fullscreen_facecam':
      case 'pip_emphasized':
      case 'split_screen':
        return 'zoom_webcam';
      default:
        return requested;
    }
  }

  clampZoomScale(requestedScale: number, maxSingleTrackZoom = 1.65): number {
    return Math.min(Math.max(1, requestedScale), maxSingleTrackZoom);
  }
}

class MultiTrackVideoSourceAdapter implements VideoSourceAdapter {
  readonly capabilities: SourceCapabilities;

  constructor(readonly source: Extract<MediaSource, { mode: 'multi_track' }>) {
    this.capabilities = {
      mode: 'multi_track',
      supportsFullscreenFacecam: true,
      supportsDynamicPip: true,
      supportsTrueSplitScreen: true,
      hasIsolatedAudioTracks: Boolean(
        source.micAudioPublicSrc || source.gameAudioPublicSrc || source.normalizedAudioSrc,
      ),
    };
  }

  getGameplayStream(): LayerStreamDescriptor {
    return {
      src: this.source.gameplayPublicSrc,
      dimensions: this.source.gameplayDimensions,
    };
  }

  getFacecamStream(): LayerStreamDescriptor {
    return {
      src: this.source.facecamPublicSrc,
      dimensions: this.source.facecamDimensions,
    };
  }

  getAudioStreams(): AudioStreamDescriptor {
    if (this.source.normalizedAudioSrc) {
      return {
        voiceSrc: this.source.normalizedAudioSrc,
        voiceFromVideo: false,
        gameAudioSrc: this.source.gameAudioPublicSrc,
      };
    }
    if (this.source.micAudioPublicSrc) {
      return {
        voiceSrc: this.source.micAudioPublicSrc,
        voiceFromVideo: false,
        gameAudioSrc: this.source.gameAudioPublicSrc,
      };
    }
    return {
      voiceSrc: this.source.facecamPublicSrc,
      voiceFromVideo: true,
      gameAudioSrc: this.source.gameAudioPublicSrc ?? this.source.gameplayPublicSrc,
    };
  }

  getFacecamCenterPoint(): { x: number; y: number } {
    const box = this.source.defaultPipBox;
    return {
      x: Math.min(1, Math.max(0, box.x + box.width / 2)),
      y: Math.min(1, Math.max(0, box.y + box.height / 2)),
    };
  }

  getDefaultPipBox(): NormalizedBoundingBox {
    return this.source.defaultPipBox;
  }

  getGameplayActionBox(): NormalizedBoundingBox {
    return this.source.gameplayActionBox;
  }

  resolveCameraCueKind(requested: CameraCueKind): CameraCueKind {
    return requested;
  }

  clampZoomScale(requestedScale: number): number {
    return Math.min(Math.max(1, requestedScale), 2.25);
  }
}

export function createVideoSourceAdapter(source: MediaSource): VideoSourceAdapter {
  if (source.mode === 'single_track') {
    return new SingleTrackVideoSourceAdapter(source);
  }
  return new MultiTrackVideoSourceAdapter(source);
}

/**
 * Helper to convert pixel bounding box to normalized [0, 1] box with clamping.
 */
export function normalizeBoundingBox(
  box: { x: number; y: number; width: number; height: number },
  frame: VideoDimensions,
): NormalizedBoundingBox {
  const x = Math.min(0.99, Math.max(0, box.x / frame.width));
  const y = Math.min(0.99, Math.max(0, box.y / frame.height));
  const width = Math.min(1 - x, Math.max(0.01, box.width / frame.width));
  const height = Math.min(1 - y, Math.max(0.01, box.height / frame.height));
  return { x, y, width, height };
}
