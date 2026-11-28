---
name: longform-vod-editor
description: >
  Edits raw horizontal recordings, livestreams, and long gameplay sessions into dynamic 16:9
  (1920x1080) YouTube-ready videos using this repository's Remotion + FFmpeg + Whisper pipeline.
  Use whenever the user asks to "editar un directo o gameplay largo", "quitar silencios de un VOD",
  "montar un vídeo horizontal 16:9", "aplicar zooms automáticos y auto-ducking a una grabación",
  or switch between single-track and multi-track (separate gameplay + facecam) editing workflows.
---

# Long-Form VOD Editor (16:9 Horizontal Pipeline)

Transform raw horizontal streams or gameplay sessions into tightly paced **1920×1080 (16:9)** edits with natural silence removal, subtle J/L-cuts, moderated organic camera movement, normalized voice audio, contextual SFX, and auto-ducked background music.

## Architecture Principle: Source-Agnostic Editing

Compositions (`LongForm.tsx`) never branch on single-track cropping assumptions directly. They consume `VideoSourceAdapter` (`src/shared/video-source-adapter.ts`):
- **`mode: "single_track"`:** Merged gameplay + webcam in one file. Camera cues execute as smooth, resolution-safe clamped zooms (`singleTrackMaxZoom <= 1.65`) toward `webcamBoundingBox` plus subtle Ken Burns micro-motion on calm stretches.
- **`mode: "multi_track"`:** Independent `gameplay.mp4` + `facecam.mp4` (plus optional isolated `micAudioPath` and `gameAudioPath`). Camera cues automatically upgrade to native fullscreen facecam cuts (`fullscreen_facecam`), animated PiP emphasis (`pip_emphasized`), and lossless split-screen (`split_screen`) without modifying any composition code.

See [references/single-vs-multi-track.md](references/single-vs-multi-track.md) for configuration schemas and transition behavior.

## Step-by-Step Workflow

### 1. Probe Input Media
Verify dimensions, FPS, duration, and audio streams:

```bash
ffprobe -v error -show_entries format=duration:stream=codec_type,width,height,r_frame_rate -of json "<VIDEO_PATH>"
```

For `single_track` recordings, extract one frame (`ffmpeg -ss 10 -i "<VIDEO_PATH>" -vframes 1 out/probe-frame.png`) to record exact `webcamBoundingBox` pixel coordinates.

### 2. Configure `config.json`
Start from `config.example.single-track.json` or `config.example.multi-track.json` and tune:
- **Pacing (`pacing`):**
  - `silenceThresholdDb`: `-34` to `-38` dB (tune to room noise floor).
  - `minSilenceDurationSec`: `0.55`–`0.75` s.
  - `paddingBeforeMs: 180`, `paddingAfterMs: 220` (always stay in the `150–250ms` window so consonants and breaths remain natural).
  - `jCutMs: 140`, `lCutMs: 120` for smooth audio-led visual transitions.
- **Camera Moderation (`camera`):**
  - `zoomCooldownSec: 10`, `maxZoomsPerMinute: 3.5` (prevents zoom fatigue; gameplay stays primary).
  - `singleTrackMaxZoom: 1.65` (preserves crispness when zooming into a baked-in webcam).
  - `kenBurnsScale: 1.04` (subtle motion during long explanations > 7.5s).
- **Audio Engineering (`audio`):**
  - `targetVoiceLufs: -14`, `normalizeVoiceTrack: true`.
  - `backgroundMusicPath`: optional track in `assets/music/`.
  - `musicBaseVolumeDb: -16`, `musicDuckedVolumeDb: -30`, `duckingAttackMs: 120`, `duckingReleaseMs: 450`.
  - `sfxDir: "assets/sfx"`, `sfxCooldownSec: 5.0`, `maxSfxPerMinute: 6`.
- **Visual Theme (`theme`):** Choose `"minimal-dark"`, `"vice-city"`, `"high-energy"`, or supply `customTheme`.

### 3. Run Analysis & Build `edit-plan.json`
```bash
npm run analyze -- --config config.json --out edit-plan.json
```

### 4. Inspect & Tune `edit-plan.json` / Remotion Studio
Review the generated summary and open Remotion Studio:

```bash
npm run preview
```

Verify:
- Silence compression ratio is tight without cutting off phrase starts/endings.
- `longForm.cameraCues` trigger only on real energy spikes, reactions, punchlines, or direct audience address.
- `longForm.sfxCues` accompany major scene jumps (`whoosh`), emphasis reactions (`pop`/`impact`), and callout entrances (`notification`) without saturating the timeline.
- Any manual edits made to `edit-plan.json` are respected verbatim during rendering (and re-validated by Zod).

See [references/editorial-pacing-and-audio.md](references/editorial-pacing-and-audio.md) for calibration tables and troubleshooting.

### 5. Render Final 16:9 Master
```bash
# Render 1920x1080 LongForm MP4 to out/<projectId>-long-16x9.mp4
npm run render:long

# Or render both LongForm (16:9) and all extracted ShortForm(s) (9:16)
npm run render:all
```

## Editorial Quality Rules
- **Gameplay clarity first:** On `single_track`, never overuse webcam zooms; keep zooms smooth (`spring_smooth` / `spring_snappy` / Bézier — never linear) and strictly clamped so black edges never appear.
- **Natural speech cadence:** Never drop padding below `150ms`; abrupt robotic jump-cuts ruin watch time.
- **Clean audio hierarchy:** Voice normalized to `-14 LUFS` sits on top, SFX sit subtly beneath (`0.28–0.36` gain), and background music stays ducked (`-30 dB`) whenever the creator speaks.
