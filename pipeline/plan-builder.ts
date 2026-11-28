import fs from 'node:fs/promises';
import path from 'node:path';
import {
  EditPlanSchema,
  ProjectConfigSchema,
  type Callout,
  type EditPlan,
  type MediaSource,
  type ProjectConfig,
} from '../src/shared/index.js';
import { resolveThemePreset } from '../src/remotion/themes/index.js';
import { stageAndDiscoverSfx, stageBackgroundMusic, stageFileIntoPublic } from './asset-stager.js';
import { analyzeAudio, normalizeAudioTrack } from './audio-analyzer.js';
import { generateCameraCues } from './editorial/camera-director.js';
import { buildCaptionsFromTranscript } from './editorial/caption-builder.js';
import { buildSpeechIntervals } from './editorial/ducking.js';
import { extractShortHighlights } from './editorial/highlight-extractor.js';
import { buildPacedTimeline } from './editorial/pacing.js';
import { generateSfxCues } from './editorial/sfx-director.js';
import { probeMedia } from './media-probe.js';
import { transcribeMedia } from './transcriber.js';
import { resolveWebcamRegion } from './webcam-detector.js';

export interface BuildPlanOptions {
  projectRoot: string;
  configPath?: string;
  editPlanOutputPath?: string;
  logger?: (msg: string) => void;
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

export async function loadProjectConfig(configPath: string): Promise<ProjectConfig> {
  const raw = JSON.parse(await fs.readFile(configPath, 'utf-8')) as unknown;
  return ProjectConfigSchema.parse(raw);
}

export async function runAnalysisPipeline(options: BuildPlanOptions): Promise<{
  plan: EditPlan;
  editPlanPath: string;
  warnings: string[];
}> {
  const log = options.logger ?? ((msg: string) => console.log(msg));
  const warnings: string[] = [];

  const configPath = path.resolve(options.projectRoot, options.configPath ?? 'config.json');
  log(`[1/7] Loading & validating configuration: ${configPath}`);
  const config = await loadProjectConfig(configPath);

  const publicDir = path.resolve(options.projectRoot, 'public');
  const publicMediaRelDir = path
    .relative(publicDir, path.resolve(options.projectRoot, config.output.publicMediaDir))
    .split(path.sep)
    .join('/');
  const mediaSubdir = publicMediaRelDir.startsWith('..') ? 'media' : publicMediaRelDir;

  // 2. Probe media & stage source video(s) into public/
  log(`[2/7] Probing media streams (mode: ${config.source.mode})...`);
  let mediaSource: MediaSource;
  let primaryAudioAnalysisInputPath: string;
  let rawDurationSec: number;

  if (config.source.mode === 'single_track') {
    const absVideoPath = path.resolve(options.projectRoot, config.source.videoPath);
    const probe = await probeMedia(absVideoPath);
    rawDurationSec = probe.durationSec;
    primaryAudioAnalysisInputPath = absVideoPath;

    const webcamRegion = await resolveWebcamRegion(
      { ...config.source, videoPath: absVideoPath },
      { width: probe.width, height: probe.height },
      probe.durationSec,
    );
    if (webcamRegion.method !== 'configured') {
      warnings.push(
        `Webcam region resolved via "${webcamRegion.method}" (${JSON.stringify(webcamRegion.pixelBox)}). Set source.webcamBoundingBox in config.json for exact framing.`,
      );
    }

    const publicVideoSrc = await stageFileIntoPublic(
      absVideoPath,
      publicDir,
      `${mediaSubdir}/source-single${path.extname(absVideoPath)}`,
    );

    mediaSource = {
      mode: 'single_track',
      originalPath: absVideoPath,
      publicSrc: publicVideoSrc,
      dimensions: { width: probe.width, height: probe.height },
      fps: probe.fps,
      durationSec: round3(probe.durationSec),
      webcamPixelBox: webcamRegion.pixelBox,
      webcamNormalizedBox: webcamRegion.normalizedBox,
      gameplayActionBox: config.source.gameplayActionBox ?? {
        x: 0.18,
        y: 0.08,
        width: 0.64,
        height: 0.84,
      },
    };
  } else {
    const absGameplay = path.resolve(options.projectRoot, config.source.gameplayVideoPath);
    const absFacecam = path.resolve(options.projectRoot, config.source.facecamVideoPath);
    const [gameplayProbe, facecamProbe] = await Promise.all([
      probeMedia(absGameplay),
      probeMedia(absFacecam),
    ]);

    rawDurationSec = Math.min(gameplayProbe.durationSec, facecamProbe.durationSec);
    primaryAudioAnalysisInputPath = config.source.micAudioPath
      ? path.resolve(options.projectRoot, config.source.micAudioPath)
      : absFacecam;

    const [gameplayPublicSrc, facecamPublicSrc] = await Promise.all([
      stageFileIntoPublic(
        absGameplay,
        publicDir,
        `${mediaSubdir}/source-gameplay${path.extname(absGameplay)}`,
      ),
      stageFileIntoPublic(
        absFacecam,
        publicDir,
        `${mediaSubdir}/source-facecam${path.extname(absFacecam)}`,
      ),
    ]);

    const micAudioPublicSrc = config.source.micAudioPath
      ? await stageFileIntoPublic(
          path.resolve(options.projectRoot, config.source.micAudioPath),
          publicDir,
          `${mediaSubdir}/source-mic${path.extname(config.source.micAudioPath)}`,
        )
      : undefined;

    const gameAudioPublicSrc = config.source.gameAudioPath
      ? await stageFileIntoPublic(
          path.resolve(options.projectRoot, config.source.gameAudioPath),
          publicDir,
          `${mediaSubdir}/source-game-audio${path.extname(config.source.gameAudioPath)}`,
        )
      : undefined;

    mediaSource = {
      mode: 'multi_track',
      gameplayOriginalPath: absGameplay,
      gameplayPublicSrc,
      gameplayDimensions: { width: gameplayProbe.width, height: gameplayProbe.height },
      facecamOriginalPath: absFacecam,
      facecamPublicSrc,
      facecamDimensions: { width: facecamProbe.width, height: facecamProbe.height },
      micAudioPublicSrc,
      gameAudioPublicSrc,
      fps: gameplayProbe.fps,
      durationSec: round3(rawDurationSec),
      defaultPipBox: config.source.defaultPipBox,
      gameplayActionBox: config.source.gameplayActionBox ?? {
        x: 0.18,
        y: 0.08,
        width: 0.64,
        height: 0.84,
      },
    };
  }

  // 3. Audio analysis (silences, energy timeline, loudness) & optional normalization
  log('[3/7] Analyzing audio (silencedetect, vocal energy profile, LUFS loudness)...');
  const audioAnalysis = await analyzeAudio(primaryAudioAnalysisInputPath, rawDurationSec, {
    silenceThresholdDb: config.pacing.silenceThresholdDb,
    minSilenceDurationSec: config.pacing.minSilenceDurationSec,
    targetVoiceLufs: config.audio.targetVoiceLufs,
  });

  let voicePreNormalized = false;
  if (config.audio.normalizeVoiceTrack) {
    const normalizedOutAbs = path.resolve(publicDir, mediaSubdir, 'voice-normalized.m4a');
    const normalizedOk = await normalizeAudioTrack(
      primaryAudioAnalysisInputPath,
      normalizedOutAbs,
      config.audio.targetVoiceLufs,
      audioAnalysis.loudness,
    );
    if (normalizedOk) {
      voicePreNormalized = true;
      mediaSource.normalizedAudioSrc = `${mediaSubdir}/voice-normalized.m4a`;
    } else {
      warnings.push('Voice track normalization skipped; falling back to software gain adjustment.');
    }
  }

  const measuredLufs = audioAnalysis.loudness?.integratedLufs ?? null;
  const computedVoiceGainDb =
    voicePreNormalized || measuredLufs === null
      ? 0
      : Math.max(-12, Math.min(18, round3(config.audio.targetVoiceLufs - measuredLufs)));

  // 4. Word-level transcription
  log(`[4/7] Running word-level transcription (provider: ${config.transcription.provider})...`);
  const transcriptionResult = await transcribeMedia(
    primaryAudioAnalysisInputPath,
    config.transcription,
    options.projectRoot,
  );
  if (transcriptionResult.warning) {
    warnings.push(transcriptionResult.warning);
  }

  // 5. Stage local SFX & music assets
  log('[5/7] Staging local SFX & background music assets...');
  const [availableSfx, stagedMusic] = await Promise.all([
    stageAndDiscoverSfx(path.resolve(options.projectRoot, config.audio.sfxDir), publicDir),
    stageBackgroundMusic(options.projectRoot, publicDir, config.audio.backgroundMusicPath),
  ]);

  if (Object.keys(availableSfx).length === 0) {
    warnings.push(
      `No SFX files found in "${config.audio.sfxDir}". Add whoosh/pop/riser/impact/notification files or run "npm run setup:demo" to synthesize starter assets.`,
    );
  }

  // 6. Editorial Decision Engines (deterministic)
  log('[6/7] Running editorial directors (pacing, camera, captions, SFX, Shorts highlights)...');
  const segments = buildPacedTimeline(
    rawDurationSec,
    audioAnalysis.silences,
    audioAnalysis.energyTimeline,
    config.pacing,
  );
  const editedLongDurationSec = round3(
    segments[segments.length - 1]?.outputEndSec ?? rawDurationSec,
  );

  const { words, chunks: captionChunks } = buildCaptionsFromTranscript(
    transcriptionResult.transcript.words,
    segments,
    audioAnalysis.energyTimeline,
    audioAnalysis.medianEnergyDb,
    config.shorts.hookKeywords,
    config.captions,
  );

  const cameraCues = generateCameraCues({
    source: mediaSource,
    segments,
    energyTimeline: audioAnalysis.energyTimeline,
    medianEnergyDb: audioAnalysis.medianEnergyDb,
    words,
    config: config.camera,
  });

  // Subtle opening chapter badge for LongForm
  const longCallouts: Callout[] =
    editedLongDurationSec >= 6
      ? [
          {
            id: 'long-intro-badge',
            startSec: 0.4,
            endSec: 3.4,
            text: config.title,
            style: 'stat-pill',
            position: 'top-left',
          },
        ]
      : [];

  const sfxCues = generateSfxCues({
    segments,
    cameraCues,
    callouts: longCallouts,
    availableSfx,
    config: config.audio,
  });

  const speechIntervals = buildSpeechIntervals(segments, words);

  const shorts = extractShortHighlights({
    projectTitle: config.title,
    segments,
    cameraCues,
    captionChunks,
    words,
    speechIntervals,
    medianEnergyDb: audioAnalysis.medianEnergyDb,
    availableSfx,
    shortsConfig: config.shorts,
    audioConfig: config.audio,
  });

  // 7. Assemble & strictly validate EditPlan with Zod
  log('[7/7] Validating edit-plan.json against Zod schema...');
  const resolvedTheme = resolveThemePreset(config.theme, config.customTheme);
  const silenceRemovedSec = round3(Math.max(0, rawDurationSec - editedLongDurationSec));
  const candidatePlan: EditPlan = {
    schemaVersion: '1.0.0',
    generatedAt: new Date().toISOString(),
    projectId: config.projectId,
    title: config.title,
    fps: config.output.fps,
    theme: resolvedTheme,
    formats: {
      longForm: { width: 1920, height: 1080 },
      shortForm: { width: 1080, height: 1920 },
    },
    source: mediaSource,
    audioMix: {
      targetVoiceLufs: config.audio.targetVoiceLufs,
      measuredVoiceLufs: measuredLufs,
      voiceGainDb: computedVoiceGainDb,
      voicePreNormalized,
      musicTrack: stagedMusic
        ? {
            src: stagedMusic.src,
            title: stagedMusic.title,
            baseVolumeDb: config.audio.musicBaseVolumeDb,
            duckedVolumeDb: config.audio.musicDuckedVolumeDb,
            attackMs: config.audio.duckingAttackMs,
            releaseMs: config.audio.duckingReleaseMs,
            fadeInSec: 1.2,
            fadeOutSec: 2.0,
          }
        : null,
      speechIntervals,
    },
    longForm: {
      durationSec: editedLongDurationSec,
      enableCaptions: config.captions.enableOnLongForm,
      captionStyle: 'minimal-bold',
      segments,
      cameraCues,
      sfxCues,
      callouts: longCallouts,
      captionChunks,
      speechIntervals,
    },
    shorts,
    stats: {
      rawDurationSec: round3(rawDurationSec),
      editedLongDurationSec,
      silenceRemovedSec,
      compressionRatio: round3(
        rawDurationSec > 0 ? Math.min(1, editedLongDurationSec / rawDurationSec) : 1,
      ),
      totalSegments: segments.length,
      totalCameraCues: cameraCues.length,
      totalSfxCues: sfxCues.length,
      totalWordsTranscribed: words.length,
      totalShortsExtracted: shorts.length,
    },
  };

  const validatedPlan = EditPlanSchema.parse(candidatePlan);
  const serialized = `${JSON.stringify(validatedPlan, null, 2)}\n`;

  const editPlanPath = path.resolve(
    options.projectRoot,
    options.editPlanOutputPath ?? config.output.editPlanPath,
  );
  await fs.mkdir(path.dirname(editPlanPath), { recursive: true });
  await fs.writeFile(editPlanPath, serialized, 'utf-8');

  // Mirror into public/edit-plan.json so Remotion Studio always loads the latest plan automatically
  await fs.mkdir(publicDir, { recursive: true });
  await fs.writeFile(path.join(publicDir, 'edit-plan.json'), serialized, 'utf-8');

  return {
    plan: validatedPlan,
    editPlanPath,
    warnings,
  };
}
