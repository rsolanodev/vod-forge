import { z } from 'zod';
import {
  NormalizedBoundingBoxSchema,
  PixelBoundingBoxSchema,
} from './config.schema.js';
import { ThemeConfigSchema } from './theme.schema.js';

export const VideoDimensionsSchema = z.object({
  width: z.number().int().positive(),
  height: z.number().int().positive(),
});

export const SingleTrackMediaSourceSchema = z.object({
  mode: z.literal('single_track'),
  /** Original source file path on disk */
  originalPath: z.string().min(1),
  /** Path relative to Remotion public/ directory (used with staticFile()) */
  publicSrc: z.string().min(1),
  /** Optional loudness-normalized voice audio track relative to public/ */
  normalizedAudioSrc: z.string().min(1).optional(),
  dimensions: VideoDimensionsSchema,
  fps: z.number().positive(),
  durationSec: z.number().positive(),
  /** Detected or configured webcam bounding box in source pixels */
  webcamPixelBox: PixelBoundingBoxSchema,
  /** Same webcam box normalized to [0, 1] */
  webcamNormalizedBox: NormalizedBoundingBoxSchema,
  /** Focal region of the gameplay normalized to [0, 1] for vertical reframing */
  gameplayActionBox: NormalizedBoundingBoxSchema,
});

export const MultiTrackMediaSourceSchema = z.object({
  mode: z.literal('multi_track'),
  gameplayOriginalPath: z.string().min(1),
  gameplayPublicSrc: z.string().min(1),
  gameplayDimensions: VideoDimensionsSchema,
  facecamOriginalPath: z.string().min(1),
  facecamPublicSrc: z.string().min(1),
  facecamDimensions: VideoDimensionsSchema,
  micAudioPublicSrc: z.string().min(1).optional(),
  gameAudioPublicSrc: z.string().min(1).optional(),
  normalizedAudioSrc: z.string().min(1).optional(),
  fps: z.number().positive(),
  durationSec: z.number().positive(),
  /** Default Picture-in-Picture rectangle in 16:9 composition space [0, 1] */
  defaultPipBox: NormalizedBoundingBoxSchema,
  /** Focal region of the gameplay normalized to [0, 1] for vertical reframing */
  gameplayActionBox: NormalizedBoundingBoxSchema,
});

export const MediaSourceSchema = z.discriminatedUnion('mode', [
  SingleTrackMediaSourceSchema,
  MultiTrackMediaSourceSchema,
]);

export const TransitionTypeSchema = z.enum([
  'hard-cut',
  'j-cut',
  'l-cut',
  'crossfade',
  'directional-wipe',
]);

export const TimelineSegmentSchema = z.object({
  id: z.string().min(1),
  /** Start time in the raw source video (seconds) */
  sourceStartSec: z.number().min(0),
  /** End time in the raw source video (seconds) */
  sourceEndSec: z.number().positive(),
  /** Start time in the edited output timeline (seconds) */
  outputStartSec: z.number().min(0),
  /** End time in the edited output timeline (seconds) */
  outputEndSec: z.number().positive(),
  /** Segment duration in seconds */
  durationSec: z.number().positive(),
  /** Audio lead-in before visual cut (J-cut) in seconds */
  jCutSec: z.number().min(0).default(0),
  /** Audio trail-out after visual cut (L-cut) in seconds */
  lCutSec: z.number().min(0).default(0),
  /** Measured audio stats for editorial transparency */
  averageEnergyDb: z.number(),
  peakEnergyDb: z.number(),
  transitionIn: TransitionTypeSchema.default('hard-cut'),
  reason: z
    .enum(['speech', 'action-peak', 'bridge', 'hook', 'progression', 'climax'])
    .default('speech'),
  /** Optional per-segment normalized gameplay focus box (keeps character/action centered) */
  gameplayFocusBox: NormalizedBoundingBoxSchema.optional(),
});

export const CameraCueKindSchema = z.enum([
  'zoom_webcam',
  'ken_burns',
  'fullscreen_facecam',
  'pip_emphasized',
  'split_screen',
]);

export const CameraEasingSchema = z.enum([
  'spring_smooth',
  'spring_snappy',
  'bezier_ease_in_out',
  'ken_burns_smooth',
]);

export const CameraTriggerSchema = z.enum([
  'vocal_peak',
  'reaction',
  'punchline',
  'hook',
  'tension',
  'direct_address',
  'explanation',
]);

export const CameraCueSchema = z.object({
  id: z.string().min(1),
  startSec: z.number().min(0),
  endSec: z.number().positive(),
  kind: CameraCueKindSchema,
  /** 0..1 intensity controlling zoom depth / emphasis */
  intensity: z.number().min(0).max(1),
  /** Target zoom multiplier (clamped by VideoSourceAdapter when single_track) */
  targetScale: z.number().min(1).max(2.5),
  /** Normalized focal point [0, 1] */
  focusPoint: z.object({
    x: z.number().min(0).max(1),
    y: z.number().min(0).max(1),
  }),
  easing: CameraEasingSchema,
  trigger: CameraTriggerSchema,
  reason: z.string().min(1),
});

/**
 * Controls smooth layout transitions in vertical Shorts (e.g. expanding gameplay
 * for visual reveals, map inspections, or key action moments, then returning to split-stack).
 */
export const ShortLayoutCueSchema = z.object({
  id: z.string().min(1),
  startSec: z.number().min(0),
  endSec: z.number().positive(),
  mode: z.enum(['split-stack', 'gameplay-expanded']),
  reason: z.string().min(1),
});

export const SfxTypeSchema = z.enum([
  'whoosh',
  'pop',
  'riser',
  'impact',
  'notification',
]);

export const SfxCueSchema = z.object({
  id: z.string().min(1),
  timeSec: z.number().min(0),
  type: SfxTypeSchema,
  /** Path relative to public/ directory */
  src: z.string().min(1),
  /** Linear gain in [0, 1] */
  volume: z.number().min(0).max(1),
  durationSec: z.number().positive().default(0.6),
  reason: z.string().min(1),
});

export const SpeechIntervalSchema = z.object({
  startSec: z.number().min(0),
  endSec: z.number().positive(),
});

export const MusicTrackConfigSchema = z.object({
  /** Path relative to public/ directory */
  src: z.string().min(1),
  title: z.string().default('Background Track'),
  baseVolumeDb: z.number().min(-40).max(0),
  duckedVolumeDb: z.number().min(-50).max(-10),
  attackMs: z.number().min(20).max(1000),
  releaseMs: z.number().min(50).max(2000),
  fadeInSec: z.number().min(0).max(10).default(1.2),
  fadeOutSec: z.number().min(0).max(10).default(2.0),
});

export const AudioMixPlanSchema = z.object({
  targetVoiceLufs: z.number(),
  measuredVoiceLufs: z.number().nullable(),
  /** Computed gain in dB applied if voice is not pre-normalized */
  voiceGainDb: z.number().min(-12).max(18),
  voicePreNormalized: z.boolean().default(false),
  musicTrack: MusicTrackConfigSchema.nullable(),
  speechIntervals: z.array(SpeechIntervalSchema),
});

export const WordTimingSchema = z.object({
  word: z.string().min(1),
  /** Source video timestamp (seconds) */
  sourceStartSec: z.number().min(0),
  sourceEndSec: z.number().positive(),
  /** Output timeline timestamp (seconds) */
  startSec: z.number().min(0),
  endSec: z.number().positive(),
  confidence: z.number().min(0).max(1).default(1),
  /** Highlighted with accent color/pop when true */
  isEmphasis: z.boolean().default(false),
});

export const CaptionChunkSchema = z.object({
  id: z.string().min(1),
  startSec: z.number().min(0),
  endSec: z.number().positive(),
  text: z.string().min(1),
  words: z.array(WordTimingSchema).min(1),
});

export const CalloutSchema = z.object({
  id: z.string().min(1),
  startSec: z.number().min(0),
  endSec: z.number().positive(),
  text: z.string().min(1),
  subtitle: z.string().optional(),
  style: z.enum(['hook-banner', 'stat-pill', 'reaction-badge']),
  position: z.enum(['top-safe', 'bottom-safe', 'top-left']).default('top-safe'),
});

export const ShortTemplateSchema = z.enum([
  'split-stack',
  'floating-cam',
  'cinema-crop',
]);

export const CaptionStylePresetSchema = z.enum([
  'viral-pop',
  'clean-neon',
  'minimal-bold',
]);

export const SafeZoneProfileSchema = z.enum([
  'universal',
  'youtube_shorts',
  'tiktok',
  'instagram_reels',
]);

export const ShortPlanSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  hookText: z.string().min(1),
  score: z.number().min(0).max(100),
  scoreBreakdown: z.object({
    energyScore: z.number(),
    hookScore: z.number(),
    cadenceScore: z.number(),
    openingHookScore: z.number(),
  }),
  template: ShortTemplateSchema,
  captionStyle: CaptionStylePresetSchema,
  safeZoneProfile: SafeZoneProfileSchema,
  durationSec: z.number().positive(),
  segments: z.array(TimelineSegmentSchema).min(1),
  cameraCues: z.array(CameraCueSchema),
  layoutCues: z.array(ShortLayoutCueSchema).default([]),
  sfxCues: z.array(SfxCueSchema),
  callouts: z.array(CalloutSchema),
  captionChunks: z.array(CaptionChunkSchema),
  speechIntervals: z.array(SpeechIntervalSchema),
});

export const LongFormPlanSchema = z.object({
  durationSec: z.number().positive(),
  enableCaptions: z.boolean().default(false),
  captionStyle: CaptionStylePresetSchema.default('minimal-bold'),
  segments: z.array(TimelineSegmentSchema).min(1),
  cameraCues: z.array(CameraCueSchema),
  sfxCues: z.array(SfxCueSchema),
  callouts: z.array(CalloutSchema),
  captionChunks: z.array(CaptionChunkSchema),
  speechIntervals: z.array(SpeechIntervalSchema),
});

export const EditPlanSchema = z.object({
  schemaVersion: z.literal('1.0.0'),
  generatedAt: z.string(),
  projectId: z.string().min(1),
  title: z.string().min(1),
  fps: z.number().int().min(24).max(60),
  /** Resolved visual ThemeConfig consumed by Remotion compositions */
  theme: ThemeConfigSchema,
  formats: z.object({
    longForm: VideoDimensionsSchema.default({ width: 1920, height: 1080 }),
    shortForm: VideoDimensionsSchema.default({ width: 1080, height: 1920 }),
  }),
  source: MediaSourceSchema,
  audioMix: AudioMixPlanSchema,
  longForm: LongFormPlanSchema,
  shorts: z.array(ShortPlanSchema),
  stats: z.object({
    rawDurationSec: z.number().positive(),
    editedLongDurationSec: z.number().positive(),
    silenceRemovedSec: z.number().min(0),
    compressionRatio: z.number().min(0).max(1),
    totalSegments: z.number().int().positive(),
    totalCameraCues: z.number().int().min(0),
    totalSfxCues: z.number().int().min(0),
    totalWordsTranscribed: z.number().int().min(0),
    totalShortsExtracted: z.number().int().min(0),
  }),
});

export type VideoDimensions = z.infer<typeof VideoDimensionsSchema>;
export type SingleTrackMediaSource = z.infer<typeof SingleTrackMediaSourceSchema>;
export type MultiTrackMediaSource = z.infer<typeof MultiTrackMediaSourceSchema>;
export type MediaSource = z.infer<typeof MediaSourceSchema>;
export type TransitionType = z.infer<typeof TransitionTypeSchema>;
export type TimelineSegment = z.infer<typeof TimelineSegmentSchema>;
export type CameraCueKind = z.infer<typeof CameraCueKindSchema>;
export type CameraEasing = z.infer<typeof CameraEasingSchema>;
export type CameraTrigger = z.infer<typeof CameraTriggerSchema>;
export type CameraCue = z.infer<typeof CameraCueSchema>;
export type ShortLayoutCue = z.infer<typeof ShortLayoutCueSchema>;
export type SfxType = z.infer<typeof SfxTypeSchema>;
export type SfxCue = z.infer<typeof SfxCueSchema>;
export type SpeechInterval = z.infer<typeof SpeechIntervalSchema>;
export type MusicTrackConfig = z.infer<typeof MusicTrackConfigSchema>;
export type AudioMixPlan = z.infer<typeof AudioMixPlanSchema>;
export type WordTiming = z.infer<typeof WordTimingSchema>;
export type CaptionChunk = z.infer<typeof CaptionChunkSchema>;
export type Callout = z.infer<typeof CalloutSchema>;
export type ShortTemplate = z.infer<typeof ShortTemplateSchema>;
export type CaptionStylePreset = z.infer<typeof CaptionStylePresetSchema>;
export type SafeZoneProfile = z.infer<typeof SafeZoneProfileSchema>;
export type ShortPlan = z.infer<typeof ShortPlanSchema>;
export type LongFormPlan = z.infer<typeof LongFormPlanSchema>;
export type EditPlan = z.infer<typeof EditPlanSchema>;
