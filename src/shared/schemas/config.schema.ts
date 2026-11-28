import { z } from 'zod';
import { ThemeConfigSchema, ThemeIdSchema } from './theme.schema.js';

/**
 * Bounding box in source video pixel coordinates.
 */
export const PixelBoundingBoxSchema = z.object({
  x: z.number().min(0),
  y: z.number().min(0),
  width: z.number().positive(),
  height: z.number().positive(),
});

/**
 * Normalized bounding box in [0, 1] relative to video frame dimensions.
 */
export const NormalizedBoundingBoxSchema = z.object({
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
  width: z.number().gt(0).max(1),
  height: z.number().gt(0).max(1),
});

export const SingleTrackSourceConfigSchema = z.object({
  mode: z.literal('single_track'),
  /** Path to the merged gameplay + facecam recording (.mp4, .mkv, .mov) */
  videoPath: z.string().min(1),
  /**
   * Optional explicit webcam bounding box in source pixels.
   * When omitted, the pipeline runs auto-detection or falls back to a safe corner box.
   */
  webcamBoundingBox: PixelBoundingBoxSchema.optional(),
  /** Preferred corner when auto-detecting webcam without explicit coordinates */
  webcamHintCorner: z
    .enum(['top-left', 'top-right', 'bottom-left', 'bottom-right', 'auto'])
    .default('auto'),
  /**
   * Optional normalized focal area of the gameplay (defaults to centered 16:9 action zone).
   * Used when reframing for 9:16 vertical Shorts.
   */
  gameplayActionBox: NormalizedBoundingBoxSchema.optional(),
});

export const MultiTrackSourceConfigSchema = z.object({
  mode: z.literal('multi_track'),
  /** Dedicated gameplay video file */
  gameplayVideoPath: z.string().min(1),
  /** Dedicated facecam video file */
  facecamVideoPath: z.string().min(1),
  /** Optional isolated creator microphone track */
  micAudioPath: z.string().min(1).optional(),
  /** Optional isolated game audio track */
  gameAudioPath: z.string().min(1).optional(),
  /** Default Picture-in-Picture placement for facecam in 16:9 LongForm */
  defaultPipBox: NormalizedBoundingBoxSchema.default({
    x: 0.75,
    y: 0.68,
    width: 0.22,
    height: 0.26,
  }),
  /** Optional normalized focal area of the gameplay for 9:16 vertical Shorts */
  gameplayActionBox: NormalizedBoundingBoxSchema.optional(),
});

export const SourceConfigSchema = z.discriminatedUnion('mode', [
  SingleTrackSourceConfigSchema,
  MultiTrackSourceConfigSchema,
]);

export const PacingConfigSchema = z.object({
  /** FFmpeg silencedetect noise threshold in dB (e.g. -35) */
  silenceThresholdDb: z.number().min(-70).max(-5).default(-35),
  /** Minimum contiguous silence duration in seconds to consider cutting */
  minSilenceDurationSec: z.number().min(0.15).max(5).default(0.55),
  /** Natural breathing padding retained before speech starts (150-250ms recommended) */
  paddingBeforeMs: z.number().min(50).max(500).default(180),
  /** Natural breathing padding retained after speech ends (150-250ms recommended) */
  paddingAfterMs: z.number().min(50).max(500).default(220),
  /** Merge two speech segments if the gap between them is smaller than this (ms) */
  minGapToCutMs: z.number().min(100).max(2000).default(350),
  /** Minimum segment length to keep in seconds */
  minSegmentDurationSec: z.number().min(0.2).max(5).default(0.6),
  /** Subtle J-cut overlap duration in ms (audio leads visual cut) */
  jCutMs: z.number().min(0).max(500).default(140),
  /** Subtle L-cut overlap duration in ms (previous audio trails after visual cut) */
  lCutMs: z.number().min(0).max(500).default(120),
});

export const CameraConfigSchema = z.object({
  /** Minimum seconds between consecutive webcam zooms (prevents zoom fatigue) */
  zoomCooldownSec: z.number().min(2).max(60).default(10),
  /** Maximum webcam zooms per minute */
  maxZoomsPerMinute: z.number().min(0.5).max(10).default(3.5),
  /** Maximum zoom scale allowed in single_track mode to preserve crispness */
  singleTrackMaxZoom: z.number().min(1.1).max(2.2).default(1.65),
  /** Subtle Ken Burns zoom factor applied during explanations/tension */
  kenBurnsScale: z.number().min(1.0).max(1.12).default(1.045),
  /** Energy threshold above median (in dB) required to trigger a reaction zoom */
  reactionEnergyDeltaDb: z.number().min(1).max(20).default(5.5),
  /** Allow fullscreen facecam cuts when running in multi_track mode */
  allowMultiTrackFullscreen: z.boolean().default(true),
  /** Allow split-screen layouts when running in multi_track mode */
  allowMultiTrackSplitScreen: z.boolean().default(true),
});

export const AudioConfigSchema = z.object({
  /** Target integrated loudness for voice track (YouTube/Shorts standard: -14 LUFS) */
  targetVoiceLufs: z.number().min(-24).max(-8).default(-14),
  /** Whether to generate a loudness-normalized audio sidecar with FFmpeg */
  normalizeVoiceTrack: z.boolean().default(true),
  /** Optional path to background music file (relative to repo root or assets/music) */
  backgroundMusicPath: z.string().optional(),
  /** Normal music level when creator is NOT speaking (in dB, e.g. -16) */
  musicBaseVolumeDb: z.number().min(-40).max(0).default(-16),
  /** Ducked music level while creator is speaking (in dB, e.g. -30) */
  musicDuckedVolumeDb: z.number().min(-50).max(-10).default(-30),
  /** Auto-ducking attack time in ms */
  duckingAttackMs: z.number().min(20).max(1000).default(120),
  /** Auto-ducking release time in ms */
  duckingReleaseMs: z.number().min(50).max(2000).default(450),
  /** Directory containing local SFX files (whoosh, pop, riser, impact, notification) */
  sfxDir: z.string().default('assets/sfx'),
  /** Minimum cooldown between any two SFX cues in seconds (golden rule: never spam) */
  sfxCooldownSec: z.number().min(1).max(30).default(5.0),
  /** Maximum SFX cues per minute */
  maxSfxPerMinute: z.number().min(1).max(20).default(6),
});

export const TranscriptionConfigSchema = z.object({
  /**
   * Transcription provider:
   * - faster-whisper: Python faster-whisper script with word timestamps
   * - json: Load pre-existing transcript JSON file (great for tests/custom pipelines)
   * - auto: Try faster-whisper, fall back gracefully if unavailable
   * - none: Skip transcription
   */
  provider: z.enum(['auto', 'faster-whisper', 'json', 'none']).default('auto'),
  /** Whisper model name (tiny, base, small, medium, large-v3) */
  model: z.string().default('small'),
  /** Language ISO code (e.g. 'es', 'en') or undefined for auto-detect */
  language: z.string().optional(),
  /** Python executable to invoke faster-whisper */
  pythonExecutable: z.string().default('python'),
  /** Device for faster-whisper ('cpu', 'cuda', 'auto') */
  device: z.enum(['auto', 'cpu', 'cuda']).default('auto'),
  /** Path to pre-computed word-level transcript JSON when provider='json' */
  transcriptJsonPath: z.string().optional(),
});

export const CuratedShortBeatSchema = z.object({
  /** Start time in raw source video (seconds) */
  sourceStartSec: z.number().min(0),
  /** End time in raw source video (seconds) */
  sourceEndSec: z.number().positive(),
  /** Narrative role of this beat */
  act: z.enum(['hook', 'progression', 'climax']).default('progression'),
  /** Human-readable beat note for edit-plan.json readability */
  label: z.string().optional(),
  /** Optional per-beat normalized focus box centering the character or visual objective */
  gameplayFocusBox: NormalizedBoundingBoxSchema.optional(),
  /** Whether to smoothly expand the gameplay panel during this beat */
  expandGameplay: z.boolean().default(false),
});

export const ShortsConfigSchema = z.object({
  /** Number of vertical Shorts to extract from the video */
  count: z.number().int().min(1).max(10).default(2),
  /** Minimum target Short duration in seconds */
  minDurationSec: z.number().min(10).max(55).default(30),
  /** Maximum target Short duration in seconds (strict <= 58s for Shorts/Reels/TikTok) */
  maxDurationSec: z.number().min(15).max(58).default(58),
  /**
   * Highlight extraction strategy:
   * - narrative-arc: Builds a 3-act condensed story (Hook 0-4s -> Progression beats -> Climax/Payoff)
   *                  across long videos, skipping boring traversal/filler.
   * - contiguous-window: Extracts the highest-scoring contiguous 30-58s clip.
   */
  extractionMode: z.enum(['narrative-arc', 'contiguous-window']).default('narrative-arc'),
  /**
   * Optional ordered list of audited narrative beats (in raw source seconds) with per-beat
   * gameplay focus boxes. When provided, Short #1 is assembled from these exact coherent beats
   * while still running silence trimming, J/L-cuts, word captions, auto-ducking, and SFX.
   */
  curatedBeats: z.array(CuratedShortBeatSchema).optional(),
  /** Optional custom hook headline displayed in the top safe-zone banner (0-4s) */
  hookHeadlineOverride: z.string().optional(),
  /** Optional generic story-beat keywords to boost progression beats (e.g. codes, locations, clues) */
  progressionKeywords: z
    .array(z.string())
    .default([
      'código',
      'codigo',
      'clave',
      'puerta',
      'búnker',
      'bunker',
      'ubicación',
      'mapa',
      'secreto',
      'oculto',
      'pista',
      'entrada',
      'tanque',
      'gratis',
      'exclusivo',
      'encontramos',
      'abrimos',
      'code',
      'secret',
      'location',
      'vault',
      'bunker',
      'unlock',
      'hidden',
      'clue',
    ]),
  /** Allow dynamic transitions between split-stack and expanded gameplay during key visual beats */
  enableDynamicLayout: z.boolean().default(true),
  /** Default visual template for vertical Shorts */
  template: z.enum(['split-stack', 'floating-cam', 'cinema-crop']).default('split-stack'),
  /** Caption preset for vertical Shorts */
  captionStyle: z.enum(['viral-pop', 'clean-neon', 'minimal-bold']).default('viral-pop'),
  /** Safe-zone profile to protect UI overlays */
  safeZoneProfile: z
    .enum(['universal', 'youtube_shorts', 'tiktok', 'instagram_reels'])
    .default('universal'),
  /** Keywords that boost hook/highlight scores (Spanish + English defaults) */
  hookKeywords: z
    .array(z.string())
    .default([
      'espera',
      'no puede ser',
      'imposible',
      'cuidado',
      'mira esto',
      'secreto',
      'truco',
      'nunca',
      'brutal',
      'locura',
      'búnker',
      'bunker',
      'tanque',
      'gratis',
      'exclusivo',
      'wait',
      'no way',
      'insane',
      'watch this',
      'clutch',
      'secret',
      'impossible',
      'what',
    ]),
});

export const CaptionsConfigSchema = z.object({
  /** Minimum words per caption chunk */
  minWordsPerChunk: z.number().int().min(1).max(4).default(2),
  /** Maximum words per caption chunk */
  maxWordsPerChunk: z.number().int().min(2).max(6).default(4),
  /** Show captions on LongForm as well (default false, enabled on Shorts) */
  enableOnLongForm: z.boolean().default(false),
});

export const OutputConfigSchema = z.object({
  /** Path where edit-plan.json will be written */
  editPlanPath: z.string().default('edit-plan.json'),
  /** Directory where final rendered MP4 files will be saved */
  outputDir: z.string().default('out'),
  /** Directory under public/ where media assets are staged for Remotion */
  publicMediaDir: z.string().default('public/media'),
  /** Target output FPS (30 or 60 recommended) */
  fps: z.number().int().min(24).max(60).default(30),
});

export const ProjectConfigSchema = z.object({
  projectId: z.string().min(1).default('vod-forge-project'),
  title: z.string().default('Untitled Edited Video'),
  /** Visual theme preset ID injected into Remotion compositions */
  theme: ThemeIdSchema.default('minimal-dark'),
  /** Optional inline custom theme overriding the preset */
  customTheme: ThemeConfigSchema.optional(),
  source: SourceConfigSchema,
  pacing: PacingConfigSchema.prefault({}),
  camera: CameraConfigSchema.prefault({}),
  audio: AudioConfigSchema.prefault({}),
  transcription: TranscriptionConfigSchema.prefault({}),
  shorts: ShortsConfigSchema.prefault({}),
  captions: CaptionsConfigSchema.prefault({}),
  output: OutputConfigSchema.prefault({}),
});

export type PixelBoundingBox = z.infer<typeof PixelBoundingBoxSchema>;
export type NormalizedBoundingBox = z.infer<typeof NormalizedBoundingBoxSchema>;
export type SourceConfig = z.infer<typeof SourceConfigSchema>;
export type SingleTrackSourceConfig = z.infer<typeof SingleTrackSourceConfigSchema>;
export type MultiTrackSourceConfig = z.infer<typeof MultiTrackSourceConfigSchema>;
export type PacingConfig = z.infer<typeof PacingConfigSchema>;
export type CameraConfig = z.infer<typeof CameraConfigSchema>;
export type AudioConfig = z.infer<typeof AudioConfigSchema>;
export type TranscriptionConfig = z.infer<typeof TranscriptionConfigSchema>;
export type CuratedShortBeat = z.infer<typeof CuratedShortBeatSchema>;
export type ShortsConfig = z.infer<typeof ShortsConfigSchema>;
export type CaptionsConfig = z.infer<typeof CaptionsConfigSchema>;
export type OutputConfig = z.infer<typeof OutputConfigSchema>;
export type ProjectConfig = z.infer<typeof ProjectConfigSchema>;
