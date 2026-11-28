import { describe, expect, it } from 'vitest';
import {
  parseEnergyTimeline,
  parseSilenceDetectOutput,
} from '../pipeline/audio-analyzer.js';
import { generateCameraCues } from '../pipeline/editorial/camera-director.js';
import { buildCaptionsFromTranscript } from '../pipeline/editorial/caption-builder.js';
import { buildSpeechIntervals } from '../pipeline/editorial/ducking.js';
import { extractShortHighlights } from '../pipeline/editorial/highlight-extractor.js';
import {
  buildPacedTimeline,
  mapSourceTimeToOutputTime,
} from '../pipeline/editorial/pacing.js';
import { generateSfxCues } from '../pipeline/editorial/sfx-director.js';
import {
  computeClampedViewportTransform,
  computeProportionalCropLayout,
  evaluateDuckingVolume,
} from '../src/remotion/utils/motion.js';
import {
  resolveThemePreset,
  THEME_PRESETS,
  viceCityTheme,
} from '../src/remotion/themes/index.js';
import { getSafeZoneRect } from '../src/remotion/utils/safe-zones.js';
import {
  AudioConfigSchema,
  CameraConfigSchema,
  CaptionsConfigSchema,
  createVideoSourceAdapter,
  PacingConfigSchema,
  ProjectConfigSchema,
  ShortsConfigSchema,
  ThemeConfigSchema,
  type MediaSource,
} from '../src/shared/index.js';

const SINGLE_TRACK_SOURCE: MediaSource = {
  mode: 'single_track',
  originalPath: 'raw.mp4',
  publicSrc: 'media/source-single.mp4',
  dimensions: { width: 1920, height: 1080 },
  fps: 30,
  durationSec: 90,
  webcamPixelBox: { x: 1460, y: 760, width: 420, height: 280 },
  webcamNormalizedBox: { x: 0.76, y: 0.7037, width: 0.2188, height: 0.2593 },
  gameplayActionBox: { x: 0.18, y: 0.08, width: 0.64, height: 0.84 },
};

const MULTI_TRACK_SOURCE: MediaSource = {
  mode: 'multi_track',
  gameplayOriginalPath: 'gameplay.mp4',
  gameplayPublicSrc: 'media/source-gameplay.mp4',
  gameplayDimensions: { width: 1920, height: 1080 },
  facecamOriginalPath: 'facecam.mp4',
  facecamPublicSrc: 'media/source-facecam.mp4',
  facecamDimensions: { width: 1920, height: 1080 },
  fps: 30,
  durationSec: 90,
  defaultPipBox: { x: 0.75, y: 0.68, width: 0.22, height: 0.26 },
  gameplayActionBox: { x: 0.18, y: 0.08, width: 0.64, height: 0.84 },
};

describe('Zod Config & VideoSourceAdapter', () => {
  it('validates single_track and multi_track configs with defaults', () => {
    const single = ProjectConfigSchema.parse({
      source: { mode: 'single_track', videoPath: 'raw.mp4' },
    });
    expect(single.pacing.paddingBeforeMs).toBeGreaterThanOrEqual(150);
    expect(single.pacing.paddingAfterMs).toBeLessThanOrEqual(250);
    expect(single.audio.targetVoiceLufs).toBe(-14);

    const multi = ProjectConfigSchema.parse({
      source: {
        mode: 'multi_track',
        gameplayVideoPath: 'gameplay.mp4',
        facecamVideoPath: 'facecam.mp4',
      },
    });
    expect(multi.source.mode).toBe('multi_track');
  });

  it('adapts camera capabilities cleanly between single_track and multi_track', () => {
    const singleAdapter = createVideoSourceAdapter(SINGLE_TRACK_SOURCE);
    expect(singleAdapter.capabilities.supportsFullscreenFacecam).toBe(false);
    expect(singleAdapter.resolveCameraCueKind('fullscreen_facecam')).toBe('zoom_webcam');
    expect(singleAdapter.clampZoomScale(2.4, 1.65)).toBe(1.65);

    const multiAdapter = createVideoSourceAdapter(MULTI_TRACK_SOURCE);
    expect(multiAdapter.capabilities.supportsFullscreenFacecam).toBe(true);
    expect(multiAdapter.capabilities.supportsTrueSplitScreen).toBe(true);
    expect(multiAdapter.resolveCameraCueKind('fullscreen_facecam')).toBe('fullscreen_facecam');
    expect(multiAdapter.getFacecamStream().cropBox).toBeUndefined();
    expect(singleAdapter.getFacecamStream().cropBox).toBeDefined();
  });
});

describe('FFmpeg Audio Parsers & Pacing Engine', () => {
  it('parses FFmpeg silencedetect logs including trailing silence', () => {
    const sampleStderr = `
      [silencedetect @ 0x1] silence_start: 4.100
      [silencedetect @ 0x1] silence_end: 7.450 | silence_duration: 3.350
      [silencedetect @ 0x1] silence_start: 18.000
    `;
    const intervals = parseSilenceDetectOutput(sampleStderr, 20);
    expect(intervals).toHaveLength(2);
    expect(intervals[0]).toEqual({ startSec: 4.1, endSec: 7.45, durationSec: 3.35 });
    expect(intervals[1]).toEqual({ startSec: 18, endSec: 20, durationSec: 2 });
  });

  it('parses FFmpeg astats energy timeline output', () => {
    const sampleOut = `
      frame:0    pts:0       pts_time:0.25
      lavfi.astats.Overall.RMS_level=-24.5
      lavfi.astats.Overall.Peak_level=-12.0
      frame:1    pts:11025   pts_time:0.50
      lavfi.astats.Overall.RMS_level=-inf
      lavfi.astats.Overall.Peak_level=-inf
    `;
    const samples = parseEnergyTimeline(sampleOut);
    expect(samples).toHaveLength(2);
    expect(samples[0]!.rmsDb).toBe(-24.5);
    expect(samples[1]!.rmsDb).toBe(-70);
  });

  it('removes dead silence while retaining breathing padding and subtle J/L-cuts', () => {
    const silences = [{ startSec: 5.0, endSec: 9.0, durationSec: 4.0 }];
    const segments = buildPacedTimeline(15, silences, [], PacingConfigSchema.parse({}));

    expect(segments).toHaveLength(2);
    // Padding preserves ~220ms after 5.0s and ~180ms before 9.0s
    expect(segments[0]!.sourceEndSec).toBeCloseTo(5.22, 2);
    expect(segments[1]!.sourceStartSec).toBeCloseTo(8.82, 2);
    // J-cut and L-cut are subtly active across the jump
    expect(segments[0]!.lCutSec).toBeGreaterThan(0);
    expect(segments[1]!.jCutSec).toBeGreaterThan(0);
    // Source timestamp inside cut silence returns null
    expect(mapSourceTimeToOutputTime(7.0, segments)).toBeNull();
    // Source timestamp inside kept segment maps cleanly
    expect(mapSourceTimeToOutputTime(10.0, segments)).toBeCloseTo(5.22 + (10 - 8.82), 2);
  });
});

describe('Editorial Directors (Camera, SFX, Captions, Highlights)', () => {
  const segments = buildPacedTimeline(
    65,
    [
      { startSec: 18, endSec: 21, durationSec: 3 },
      { startSec: 42, endSec: 45, durationSec: 3 },
    ],
    [],
    PacingConfigSchema.parse({}),
  );

  const energyTimeline = Array.from({ length: 240 }, (_, i) => {
    const t = i * 0.25;
    const isPeak = (t >= 8 && t <= 9) || (t >= 11 && t <= 12) || (t >= 30 && t <= 31);
    return {
      timeSec: t,
      rmsDb: isPeak ? -12 : -25,
      peakDb: isPeak ? -4 : -17,
    };
  });

  it('enforces zoom moderation cooldown and upgrades to fullscreen_facecam in multi_track', () => {
    const camConfig = CameraConfigSchema.parse({
      zoomCooldownSec: 10,
      maxZoomsPerMinute: 3,
      reactionEnergyDeltaDb: 5,
    });

    const singleCues = generateCameraCues({
      source: SINGLE_TRACK_SOURCE,
      segments,
      energyTimeline,
      medianEnergyDb: -25,
      words: [],
      config: camConfig,
    });

    const nonKbSingle = singleCues.filter((c) => c.kind !== 'ken_burns');
    expect(nonKbSingle.length).toBeGreaterThan(0);
    expect(nonKbSingle.every((c) => c.kind === 'zoom_webcam')).toBe(true);
    // Ensure cooldown respected between every pair of zooms
    for (let i = 1; i < nonKbSingle.length; i++) {
      expect(nonKbSingle[i]!.startSec - nonKbSingle[i - 1]!.endSec).toBeGreaterThanOrEqual(
        camConfig.zoomCooldownSec - 0.01,
      );
    }

    const multiCues = generateCameraCues({
      source: MULTI_TRACK_SOURCE,
      segments,
      energyTimeline,
      medianEnergyDb: -25,
      words: [],
      config: camConfig,
    });
    expect(multiCues.some((c) => c.kind === 'fullscreen_facecam')).toBe(true);
  });

  it('enforces SFX cooldown so sound effects never saturate the mix', () => {
    const sfxConfig = AudioConfigSchema.parse({ sfxCooldownSec: 5, maxSfxPerMinute: 6 });
    const cues = generateSfxCues({
      segments,
      cameraCues: [
        {
          id: 'c1',
          startSec: 2,
          endSec: 4,
          kind: 'zoom_webcam',
          intensity: 0.85,
          targetScale: 1.5,
          focusPoint: { x: 0.8, y: 0.8 },
          easing: 'spring_snappy',
          trigger: 'reaction',
          reason: 'Peak 1',
        },
        {
          id: 'c2',
          startSec: 4.5,
          endSec: 6.5,
          kind: 'zoom_webcam',
          intensity: 0.85,
          targetScale: 1.5,
          focusPoint: { x: 0.8, y: 0.8 },
          easing: 'spring_snappy',
          trigger: 'reaction',
          reason: 'Peak 2 (too close)',
        },
      ],
      callouts: [],
      availableSfx: {
        whoosh: 'assets/sfx/whoosh.wav',
        pop: 'assets/sfx/pop.wav',
        impact: 'assets/sfx/impact.wav',
      },
      config: sfxConfig,
    });

    for (let i = 1; i < cues.length; i++) {
      expect(cues[i]!.timeSec - cues[i - 1]!.timeSec).toBeGreaterThanOrEqual(5 - 0.01);
    }
  });

  it('groups word timings into 2-4 word caption chunks and extracts 30-58s Shorts', () => {
    const rawWords = Array.from({ length: 100 }, (_, i) => ({
      word: i === 0 ? 'Espera!' : i % 15 === 0 ? 'BRUTAL!' : `palabra${i}`,
      startSec: 0.5 + i * 0.45,
      endSec: 0.85 + i * 0.45,
      confidence: 0.98,
    }));

    const { words, chunks } = buildCaptionsFromTranscript(
      rawWords,
      segments,
      energyTimeline,
      -25,
      ['espera', 'brutal'],
      CaptionsConfigSchema.parse({ minWordsPerChunk: 2, maxWordsPerChunk: 4 }),
    );

    expect(chunks.length).toBeGreaterThan(5);
    expect(chunks.every((c) => c.words.length >= 1 && c.words.length <= 4)).toBe(true);
    expect(words[0]!.isEmphasis).toBe(true);

    const speechIntervals = buildSpeechIntervals(segments, words);
    const shorts = extractShortHighlights({
      projectTitle: 'Test Stream',
      segments,
      cameraCues: [],
      captionChunks: chunks,
      words,
      speechIntervals,
      medianEnergyDb: -25,
      availableSfx: { notification: 'assets/sfx/notification.wav', whoosh: 'assets/sfx/whoosh.wav' },
      shortsConfig: ShortsConfigSchema.parse({ count: 1, minDurationSec: 30, maxDurationSec: 58 }),
      audioConfig: AudioConfigSchema.parse({}),
    });

    expect(shorts).toHaveLength(1);
    expect(shorts[0]!.durationSec).toBeGreaterThanOrEqual(29.5);
    expect(shorts[0]!.durationSec).toBeLessThanOrEqual(58.5);
    expect(shorts[0]!.callouts.length).toBeGreaterThan(0);
  });
});

describe('Remotion Motion, Auto-Ducking & Safe Zones', () => {
  it('clamps viewport zoom translation so single-track corner zooms never show black edges', () => {
    const width = 1920;
    const height = 1080;
    const scale = 1.6;
    const transform = computeClampedViewportTransform(scale, { x: 0.95, y: 0.95 }, width, height);

    const maxTx = ((scale - 1) * width) / 2;
    const maxTy = ((scale - 1) * height) / 2;
    expect(Math.abs(transform.translateX)).toBeLessThanOrEqual(maxTx + 0.001);
    expect(Math.abs(transform.translateY)).toBeLessThanOrEqual(maxTy + 0.001);
  });

  it('ducks background music volume during speech and recovers cleanly during silence', () => {
    const music = {
      src: 'assets/music/bed.wav',
      title: 'Bed',
      baseVolumeDb: -16,
      duckedVolumeDb: -30,
      attackMs: 120,
      releaseMs: 400,
      fadeInSec: 0,
      fadeOutSec: 0,
    };
    const speech = [{ startSec: 2, endSec: 5 }];

    const beforeSpeech = evaluateDuckingVolume(1.0, 10, music, speech);
    const duringSpeech = evaluateDuckingVolume(3.5, 10, music, speech);
    const midRelease = evaluateDuckingVolume(5.2, 10, music, speech);
    const afterRelease = evaluateDuckingVolume(6.5, 10, music, speech);

    expect(duringSpeech).toBeLessThan(beforeSpeech * 0.35);
    expect(midRelease).toBeGreaterThan(duringSpeech);
    expect(midRelease).toBeLessThan(afterRelease);
    expect(afterRelease).toBeCloseTo(beforeSpeech, 4);
  });

  it('preserves exact 1:1 native aspect ratio across split-stack and expanded vertical containers', () => {
    const source = { width: 1280, height: 720 };
    const cropBox = { x: 0.295, y: 0.1, width: 0.59, height: 0.8 };
    const nativeAspect = source.width / source.height;

    for (const container of [
      { width: 1036, height: 1180 }, // split-stack bottom panel
      { width: 1036, height: 1520 }, // gameplay-expanded bottom panel
      { width: 1036, height: 660 },  // split-stack top facecam panel
      { width: 1036, height: 320 },  // compact header facecam panel
    ]) {
      const layout = computeProportionalCropLayout(source, container, cropBox);
      expect(layout.widthPx / layout.heightPx).toBeCloseTo(nativeAspect, 5);
      // Full container coverage (no black edges)
      expect(layout.leftPx).toBeLessThanOrEqual(0.001);
      expect(layout.topPx).toBeLessThanOrEqual(0.001);
      expect(layout.leftPx + layout.widthPx).toBeGreaterThanOrEqual(container.width - 0.001);
      expect(layout.topPx + layout.heightPx).toBeGreaterThanOrEqual(container.height - 0.001);
    }
  });

  it('computes strict universal vertical safe zones protecting Shorts/TikTok/Reels overlays', () => {
    const rect = getSafeZoneRect('universal', 1080, 1920);
    expect(rect.top).toBeGreaterThanOrEqual(200);
    expect(rect.bottom).toBeGreaterThanOrEqual(430);
    expect(rect.right).toBeGreaterThanOrEqual(165);
    expect(rect.safeWidth).toBeLessThan(1080 - 200);
  });
});

describe('Decoupled ThemeConfig System & Narrative-Arc Extraction', () => {
  it('validates all built-in theme presets including Vice City neon tokens', () => {
    for (const preset of Object.values(THEME_PRESETS)) {
      expect(() => ThemeConfigSchema.parse(preset)).not.toThrow();
    }
    const resolved = resolveThemePreset('vice-city');
    expect(resolved.id).toBe('vice-city');
    expect(resolved.palette.gradientStart).toBe('#2B32B2');
    expect(resolved.palette.gradientMid).toBe('#8A2BE2');
    expect(resolved.palette.gradientEnd).toBe('#FF1E8A');
    expect(resolved.palette.accentPrimary).toBe('#00F5D4');
    expect(resolved.palette.accentSecondary).toBe('#FF2A85');
    expect(resolved.palette.strokeColor).toBe('#120422');
    expect(resolved.decorations.backgroundAtmosphere).toBe('palm-silhouettes');
    expect(viceCityTheme.id).toBe('vice-city');
  });

  it('extracts a 3-act narrative-arc Short (Hook -> Progression -> Climax) from long videos', () => {
    const longSegments = buildPacedTimeline(300, [], [], PacingConfigSchema.parse({}));
    const rawWords = [
      // Opening hook around 2-6s
      { word: 'Vamos', startSec: 2.0, endSec: 2.4, confidence: 0.99 },
      { word: 'a', startSec: 2.45, endSec: 2.6, confidence: 0.99 },
      { word: 'encontrar', startSec: 2.65, endSec: 3.2, confidence: 0.99 },
      { word: 'un', startSec: 3.25, endSec: 3.4, confidence: 0.99 },
      { word: 'búnker', startSec: 3.45, endSec: 4.0, confidence: 0.99 },
      { word: 'secreto', startSec: 4.05, endSec: 4.6, confidence: 0.99 },
      { word: 'con', startSec: 4.65, endSec: 4.9, confidence: 0.99 },
      { word: 'tanque', startSec: 4.95, endSec: 5.5, confidence: 0.99 },
      { word: 'gratis!', startSec: 5.55, endSec: 6.1, confidence: 0.99 },
      // Middle progression beats spread across 45s..210s
      ...Array.from({ length: 8 }, (_, b) => {
        const base = 45 + b * 22;
        return [
          { word: 'Aquí', startSec: base, endSec: base + 0.5, confidence: 0.98 },
          { word: 'el', startSec: base + 0.55, endSec: base + 0.8, confidence: 0.98 },
          { word: 'código', startSec: base + 0.85, endSec: base + 1.4, confidence: 0.98 },
          { word: 'del', startSec: base + 1.45, endSec: base + 1.7, confidence: 0.98 },
          { word: 'búnker', startSec: base + 1.75, endSec: base + 2.3, confidence: 0.98 },
          { word: 'es', startSec: base + 2.35, endSec: base + 2.6, confidence: 0.98 },
          { word: '2975', startSec: base + 2.65, endSec: base + 3.4, confidence: 0.98 },
          { word: 'exacto.', startSec: base + 3.45, endSec: base + 4.3, confidence: 0.98 },
        ];
      }).flat(),
      // Climax at 250-256s
      { word: 'Ya', startSec: 250.0, endSec: 250.4, confidence: 0.99 },
      { word: 'tenemos', startSec: 250.45, endSec: 251.1, confidence: 0.99 },
      { word: 'el', startSec: 251.15, endSec: 251.4, confidence: 0.99 },
      { word: 'tanque', startSec: 251.45, endSec: 252.1, confidence: 0.99 },
      { word: 'exclusivo', startSec: 252.15, endSec: 253.0, confidence: 0.99 },
      { word: 'desbloqueado', startSec: 253.05, endSec: 254.1, confidence: 0.99 },
      { word: 'brutal!', startSec: 254.15, endSec: 255.2, confidence: 0.99 },
    ];

    const { words, chunks } = buildCaptionsFromTranscript(
      rawWords,
      longSegments,
      [],
      -25,
      ['búnker', 'tanque', 'secreto', 'gratis', 'brutal'],
      CaptionsConfigSchema.parse({}),
    );

    const shorts = extractShortHighlights({
      projectTitle: 'Búnker Secreto',
      segments: longSegments,
      cameraCues: [],
      captionChunks: chunks,
      words,
      speechIntervals: buildSpeechIntervals(longSegments, words),
      medianEnergyDb: -25,
      availableSfx: {
        impact: 'assets/sfx/impact.wav',
        whoosh: 'assets/sfx/whoosh.wav',
        notification: 'assets/sfx/notification.wav',
      },
      shortsConfig: ShortsConfigSchema.parse({
        count: 1,
        minDurationSec: 35,
        maxDurationSec: 58,
        extractionMode: 'narrative-arc',
        enableDynamicLayout: true,
      }),
      audioConfig: AudioConfigSchema.parse({}),
    });

    expect(shorts).toHaveLength(1);
    const s = shorts[0]!;
    expect(s.segments.some((seg) => seg.reason === 'hook')).toBe(true);
    expect(s.segments.some((seg) => seg.reason === 'progression')).toBe(true);
    expect(s.segments.some((seg) => seg.reason === 'climax')).toBe(true);
    expect(s.layoutCues.length).toBeGreaterThan(0);
    expect(s.sfxCues[0]?.type).toBe('impact');
    expect(s.durationSec).toBeLessThanOrEqual(58.5);
  });
});
