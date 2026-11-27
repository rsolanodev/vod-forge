import fs from 'node:fs/promises';
import path from 'node:path';
import { runBinary } from '../pipeline/utils/exec.js';

/**
 * Generates ready-to-use starter SFX assets (`assets/sfx/*.wav`),
 * an ambient background music bed (`assets/music/chill-synth-bed.wav`),
 * a realistic synthetic single-track gameplay + webcam demo video (`samples/demo-recording.mp4`),
 * a matching word-level demo transcript (`samples/demo-transcript.json`),
 * and a default `config.json` (only if not already present) so the full pipeline
 * can be verified end-to-end immediately with zero external downloads.
 */
async function synthesizeStarterSfx(sfxDir: string) {
  await fs.mkdir(sfxDir, { recursive: true });

  const sfxRecipes: Array<{ name: string; filter: string; duration: number }> = [
    {
      name: 'whoosh.wav',
      // Filtered pink-noise sweep with bell envelope
      filter:
        "anoisesrc=color=pink:duration=0.45,bandpass=f=750:width_type=h:w=900,afade=t=in:st=0:d=0.14,afade=t=out:st=0.20:d=0.25,volume=0.45",
      duration: 0.45,
    },
    {
      name: 'pop.wav',
      // Crisp percussive pitch-drop pop
      filter:
        "aevalsrc=exprs='sin(2*PI*(520*exp(-18*t)+120)*t)*exp(-22*t)':s=48000:d=0.18,volume=0.55",
      duration: 0.18,
    },
    {
      name: 'impact.wav',
      // Deep punchy cinematic sub-thump
      filter:
        "aevalsrc=exprs='(sin(2*PI*(130*exp(-7*t)+42)*t)+0.25*sin(2*PI*220*t)*exp(-14*t))*exp(-6.5*t)':s=48000:d=0.55,lowpass=f=260,volume=0.7",
      duration: 0.55,
    },
    {
      name: 'riser.wav',
      // Rising tension swell
      filter:
        "aevalsrc=exprs='sin(2*PI*(180+420*t*t)*t)*(t/1.2)':s=48000:d=1.2,afade=t=out:st=1.05:d=0.15,volume=0.35",
      duration: 1.2,
    },
    {
      name: 'notification.wav',
      // Clean two-tone UI chime
      filter:
        "aevalsrc=exprs='(lt(t,0.12)*sin(2*PI*880*t)*exp(-14*t)+gte(t,0.12)*sin(2*PI*1318.5*(t-0.12))*exp(-10*(t-0.12)))':s=48000:d=0.45,volume=0.45",
      duration: 0.45,
    },
  ];

  for (const recipe of sfxRecipes) {
    const outPath = path.join(sfxDir, recipe.name);
    await runBinary('ffmpeg', [
      '-y',
      '-hide_banner',
      '-loglevel',
      'error',
      '-f',
      'lavfi',
      '-i',
      recipe.filter,
      '-t',
      String(recipe.duration),
      '-ar',
      '48000',
      '-ac',
      '2',
      outPath,
    ]);
  }
}

async function synthesizeMusicBed(musicDir: string) {
  await fs.mkdir(musicDir, { recursive: true });
  const outPath = path.join(musicDir, 'chill-synth-bed.wav');

  // Warm ambient minor-9th synth pad loop (16s seamless-friendly)
  const expr =
    '0.18*sin(2*PI*110*t)+0.14*sin(2*PI*164.81*t)+0.12*sin(2*PI*196*t)+0.10*sin(2*PI*246.94*t)+0.06*sin(2*PI*329.63*t)*(0.7+0.3*sin(2*PI*0.25*t))';

  await runBinary('ffmpeg', [
    '-y',
    '-hide_banner',
    '-loglevel',
    'error',
    '-f',
    'lavfi',
    '-i',
    `aevalsrc=exprs='${expr}':s=48000:d=16,lowpass=f=1200,afade=t=in:st=0:d=0.8,afade=t=out:st=15.2:d=0.8`,
    '-ar',
    '48000',
    '-ac',
    '2',
    outPath,
  ]);
}

async function synthesizeDemoRecording(samplesDir: string) {
  await fs.mkdir(samplesDir, { recursive: true });
  const outVideo = path.join(samplesDir, 'demo-recording.mp4');

  // 18-second synthetic 1280x720 single-track recording:
  // - Background simulates dynamic gameplay grid
  // - Bottom-right box (x=960, y=500, w=290, h=190) simulates creator webcam box
  // - Audio has 3 clear speech segments separated by dead silences (4.2-6.8s and 11.4-13.8s)
  //   plus a loud reaction peak around 8.2-9.6s to trigger a moderated webcam zoom!
  const audioExpr = [
    // Segment 1: 0.4s - 4.0s normal speaking energy
    'between(t,0.4,4.0)*(0.18*sin(2*PI*195*t)+0.10*sin(2*PI*390*t))*(0.6+0.4*sin(2*PI*4*t))',
    // Segment 2: 7.0s - 11.2s speech with loud reaction peak at 8.2s - 9.6s
    '+between(t,7.0,11.2)*(0.18+0.55*between(t,8.2,9.6))*(sin(2*PI*220*t)+0.4*sin(2*PI*440*t))*(0.65+0.35*sin(2*PI*5*t))',
    // Segment 3: 14.0s - 17.6s outro speech
    '+between(t,14.0,17.6)*(0.20*sin(2*PI*185*t)+0.12*sin(2*PI*370*t))*(0.6+0.4*sin(2*PI*3.5*t))',
  ].join('');

  const videoFilter = [
    'color=c=#0f172a:s=1280x720:r=30:d=18[bg]',
    'testsrc2=s=1280x720:r=30:d=18,eq=brightness=-0.12:saturation=1.2[game]',
    '[bg][game]overlay=0:0[base]',
    // Distinct warm colored rectangle simulating a bottom-right streamer webcam
    'color=c=#f97316:s=290x190:r=30:d=18,drawbox=x=8:y=8:w=274:h=174:color=#1e293b:t=fill,drawbox=x=95:y=42:w=100:h=100:color=#fde68a:t=fill[cam]',
    '[base][cam]overlay=x=960:y=500[vout]',
  ].join(';');

  await runBinary('ffmpeg', [
    '-y',
    '-hide_banner',
    '-loglevel',
    'error',
    '-filter_complex',
    videoFilter,
    '-f',
    'lavfi',
    '-i',
    `aevalsrc=exprs='${audioExpr}':s=48000:d=18`,
    '-map',
    '[vout]',
    '-map',
    '0:a',
    '-c:v',
    'libx264',
    '-preset',
    'veryfast',
    '-pix_fmt',
    'yuv420p',
    '-c:a',
    'aac',
    '-b:a',
    '192k',
    '-t',
    '18',
    outVideo,
  ]);

  // Matching word-level demo transcript (source timestamps)
  const demoTranscript = {
    language: 'es',
    words: [
      { word: 'Espera,', startSec: 0.5, endSec: 0.95, confidence: 0.99 },
      { word: 'mira', startSec: 1.0, endSec: 1.35, confidence: 0.99 },
      { word: 'esto', startSec: 1.38, endSec: 1.7, confidence: 0.98 },
      { word: 'que', startSec: 1.75, endSec: 1.95, confidence: 0.99 },
      { word: 'acaba', startSec: 2.0, endSec: 2.45, confidence: 0.98 },
      { word: 'de', startSec: 2.48, endSec: 2.65, confidence: 0.99 },
      { word: 'pasar', startSec: 2.7, endSec: 3.15, confidence: 0.98 },
      { word: 'aquí.', startSec: 3.2, endSec: 3.7, confidence: 0.97 },

      { word: 'Cuidado,', startSec: 7.1, endSec: 7.55, confidence: 0.99 },
      { word: 'no', startSec: 7.6, endSec: 7.82, confidence: 0.99 },
      { word: 'puede', startSec: 7.85, endSec: 8.15, confidence: 0.99 },
      { word: 'ser!', startSec: 8.2, endSec: 8.55, confidence: 0.99 },
      { word: 'QUÉ', startSec: 8.6, endSec: 8.92, confidence: 0.98 },
      { word: 'LOCURA', startSec: 8.95, endSec: 9.45, confidence: 0.99 },
      { word: 'de', startSec: 9.5, endSec: 9.7, confidence: 0.99 },
      { word: 'jugada', startSec: 9.75, endSec: 10.25, confidence: 0.98 },
      { word: 'brutal!', startSec: 10.3, endSec: 10.95, confidence: 0.99 },

      { word: 'Chicos,', startSec: 14.1, endSec: 14.6, confidence: 0.99 },
      { word: 'este', startSec: 14.65, endSec: 14.95, confidence: 0.99 },
      { word: 'truco', startSec: 15.0, endSec: 15.45, confidence: 0.99 },
      { word: 'siempre', startSec: 15.5, endSec: 16.0, confidence: 0.98 },
      { word: 'funciona', startSec: 16.05, endSec: 16.75, confidence: 0.99 },
      { word: 'perfecto.', startSec: 16.8, endSec: 17.45, confidence: 0.99 },
    ],
  };

  await fs.writeFile(
    path.join(samplesDir, 'demo-transcript.json'),
    `${JSON.stringify(demoTranscript, null, 2)}\n`,
    'utf-8',
  );
}

async function main() {
  const projectRoot = process.cwd();
  console.log('\n=== vod-forge :: Demo Workspace & Starter Assets Setup ===\n');

  console.log('[1/3] Synthesizing starter SFX library in assets/sfx/...');
  await synthesizeStarterSfx(path.join(projectRoot, 'assets', 'sfx'));

  console.log('[2/3] Synthesizing ambient background music in assets/music/...');
  await synthesizeMusicBed(path.join(projectRoot, 'assets', 'music'));

  console.log('[3/3] Generating synthetic demo recording + transcript in samples/...');
  await synthesizeDemoRecording(path.join(projectRoot, 'samples'));

  const configPath = path.join(projectRoot, 'config.json');
  try {
    await fs.access(configPath);
    console.log('  (config.json already exists; keeping your existing configuration)');
  } catch {
    const demoConfig = {
      projectId: 'demo-gameplay',
      title: 'Jugada Brutal — Demo vod-forge',
      source: {
        mode: 'single_track',
        videoPath: 'samples/demo-recording.mp4',
        webcamBoundingBox: {
          x: 960,
          y: 500,
          width: 290,
          height: 190,
        },
      },
      pacing: {
        silenceThresholdDb: -34,
        minSilenceDurationSec: 0.55,
        paddingBeforeMs: 180,
        paddingAfterMs: 220,
        jCutMs: 140,
        lCutMs: 120,
      },
      camera: {
        zoomCooldownSec: 6,
        maxZoomsPerMinute: 4,
        singleTrackMaxZoom: 1.65,
        kenBurnsScale: 1.04,
        reactionEnergyDeltaDb: 4.5,
      },
      audio: {
        targetVoiceLufs: -14,
        normalizeVoiceTrack: true,
        backgroundMusicPath: 'assets/music/chill-synth-bed.wav',
        musicBaseVolumeDb: -16,
        musicDuckedVolumeDb: -30,
        sfxDir: 'assets/sfx',
        sfxCooldownSec: 3.5,
      },
      transcription: {
        provider: 'json',
        transcriptJsonPath: 'samples/demo-transcript.json',
      },
      shorts: {
        count: 1,
        minDurationSec: 10,
        maxDurationSec: 58,
        template: 'split-stack',
        captionStyle: 'viral-pop',
        safeZoneProfile: 'universal',
      },
      captions: {
        minWordsPerChunk: 2,
        maxWordsPerChunk: 4,
        enableOnLongForm: false,
      },
      output: {
        editPlanPath: 'edit-plan.json',
        outputDir: 'out',
        fps: 30,
      },
    };
    await fs.writeFile(configPath, `${JSON.stringify(demoConfig, null, 2)}\n`, 'utf-8');
    console.log('  Created starter config.json pointing to samples/demo-recording.mp4');
  }

  console.log('\nDemo assets ready! Next run:');
  console.log('  npm run analyze');
  console.log('  npm run preview   (or npm run render:all)\n');
}

main().catch((err) => {
  console.error('\n[vod-forge] Demo setup failed:');
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
