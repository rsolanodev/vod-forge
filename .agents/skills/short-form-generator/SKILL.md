---
name: short-form-generator
description: >
  Extracts, calibrates, previews, and renders high-retention vertical Shorts, Reels, and TikToks
  (9:16, 1080x1920, 30fps or 60fps) from any raw long-form video, stream VOD, or gameplay
  recording using this repository's Remotion + FFmpeg + Whisper pipeline. Use whenever the user
  asks to "crear un short a partir de un vídeo", "extraer un Reel o TikTok", "hacer un clip
  vertical de un directo", "generar shorts automáticamente", or reframe horizontal footage with
  word-level captions, safe zones, auto-ducking, and injectable visual themes.
---

# Short-Form Generator (9:16 Vertical Pipeline)

Produce publish-ready vertical videos (**1080×1920**, 30fps or 60fps) from any horizontal source recording (`single_track` or `multi_track`), parameterized entirely by project config, camera framing, and injectable `ThemeConfig` presets.

## Prerequisites & Inputs to Confirm

Before running the pipeline, gather or inspect:
1. **Input source:** Path to raw video (`mode: "single_track"`) or separate `gameplayVideoPath` + `facecamVideoPath` (`mode: "multi_track"`).
2. **Camera framing (`single_track` only):** Pixel coordinates `webcamBoundingBox: { x, y, width, height }` and normalized `gameplayActionBox`. If unknown, probe a sample frame first (Step 1).
3. **Visual theme:** Preset ID (`vice-city`, `minimal-dark`, `high-energy`) or custom `ThemeConfig` object.
4. **Target parameters:** Duration range (`30–58s`, recommended `45–58s` for narrative arcs), FPS (`30` or `60`), layout template (`split-stack`, `floating-cam`, `cinema-crop`), and safe-zone profile (`universal`, `youtube_shorts`, `tiktok`, `instagram_reels`).

## Step-by-Step Workflow

### 1. Probe the Source Video & Calibrate Framing (Single-Track)
Extract resolution/FPS and a preview frame to measure the exact webcam coordinates so the webcam crop is crisp and never leaks into the gameplay panel:

```bash
ffprobe -v error -show_entries format=duration:stream=codec_type,width,height,r_frame_rate -of json "<VIDEO_PATH>"
ffmpeg -y -hide_banner -loglevel error -ss 10 -i "<VIDEO_PATH>" -vframes 1 out/probe-frame.png
```

- Set `source.webcamBoundingBox` slightly **inside** any baked-in stream overlay border to avoid clipping HUD text.
- **Anti-duplication rule:** Set `source.gameplayActionBox` so its bounding region does not overlap `webcamBoundingBox` (for example, if the webcam occupies `x = 0..0.28` on the left, start `gameplayActionBox.x` at `>= 0.295`).
- See [references/safe-zones-and-layouts.md](references/safe-zones-and-layouts.md) for framing formulas and platform safe zones.

### 2. Configure the Project (`config.json`)
Create or update `config.json` (starting from `config.example.single-track.json` or `config.example.multi-track.json`):

- Set `"theme": "<preset-id>"` (e.g., `"vice-city"`, `"minimal-dark"`, `"high-energy"`).
- Set `"output": { "fps": 60 }` for smooth 60fps Shorts (or `30` to match source).
- Configure `shorts`:
  - `"extractionMode": "narrative-arc"` for long videos (> 90s) to condense a complete **3-act story (Hook 0–4s → Key Progression Beats → Climax/Payoff)** while skipping dead traversal.
  - `"extractionMode": "contiguous-window"` to clip a single unbroken 30–58s highlight moment.
  - `"enableDynamicLayout": true` to alternate organically between `split-stack` and `gameplay-expanded` (with aspect-ratio-locked webcam framing) during key visual moments.
  - `"safeZoneProfile": "universal"` to protect YouTube Shorts, TikTok, and Instagram Reels UI overlays simultaneously.
- Configure `transcription`:
  - `"provider": "faster-whisper"` (or `"auto"`) with `"language"` set to the speaker's ISO code (e.g., `"es"`, `"en"`).
  - Or `"provider": "json"` with `"transcriptJsonPath"` to reuse a cached word-level transcript across rapid iterations.

### 3. Run the Analysis & Editorial Pipeline
Generate the Zod-validated `edit-plan.json` (also mirrored to `public/edit-plan.json`):

```bash
npm run analyze -- --config config.json --out edit-plan.json
```

### 4. Audit `edit-plan.json` & Transcript Coherence Before Rendering (Mandatory QA Gate)
Never render blindly. Read the generated Short's spoken dialogue segment-by-segment (and inspect the full transcript when working with long VODs) to verify:
- **Opening Hook (0–4s):** First segment delivers the video's core premise cleanly (no greeting filler or mid-sentence fragments) paired with a `hook-banner` callout and a measured `impact` SFX.
- **Coherent Dialogue & Zero Meta-Chatter:** Every spoken beat must make complete sense to the viewer on its own. Strip meta-recording chatter (e.g. mentions of *"Reels"*, *"TikTok"*, *"este punto del vídeo"*, *"en directo"*) and dead travel transitions. When maximum editorial precision is needed, supply audited `shorts.curatedBeats` in `config.json` with exact `sourceStartSec`/`sourceEndSec` boundaries.
- **Character & Action Centering (`gameplayFocusBox`):** Verify that the playable character, vehicle, keypad, or UI objective is **centered** inside the vertical gameplay panel (never pushed off to the edge) and rendered with strict 1:1 proportional cover scaling (no stretching). Use per-beat `gameplayFocusBox` overrides when different shots shift the subject (e.g., `y >= 0.36` to center a third-person character strictly below a top-left webcam).
- **Camera & SFX restraint:** Zooms use calibrated `spring` curves with cooldowns (`>= 7s` between zooms inside Shorts); SFX cues stay restrained (`<= 5` cues per minute, cooldown `>= 5s`).
- **Auto-ducking:** `audioMix.musicTrack` ducks smoothly (`musicBaseVolumeDb` → `musicDuckedVolumeDb`) across `short.speechIntervals`.
- See [references/narrative-heuristics.md](references/narrative-heuristics.md) for tuning guidance.

### 5. Visual Still QA (Fast Frame Verification)
Render 2–3 key still frames (hook, expanded layout, safe-zone overlay) before encoding the full MP4:

```bash
npx remotion still src/remotion/index.ts ShortForm out/qa-hook.png --frame=72
npx remotion still src/remotion/index.ts ShortForm out/qa-safezone.png --frame=360 --props='{"showSafeZoneGuides":true}'
```

Inspect the stills to confirm:
- No baked-in webcam edges bleed into the bottom gameplay panel.
- Captions (2–4 words per chunk) and hook banners remain 100% inside the dashed safe-zone box.
- Creator's face stays naturally proportioned during `gameplay-expanded` transitions.

### 6. Preview or Render Final Short(s)
```bash
# Interactive visual inspection & manual tweaking
npm run preview

# Render all extracted Shorts to out/<projectId>-short-XX-9x16.mp4
npm run render:short

# Render a specific Short index with custom quality
npx tsx scripts/render.ts --target short --short-index 0 --plan edit-plan.json --crf 18
```

## Editorial Quality Rules
- **Never spam zooms or SFX:** Every camera zoom or SFX must reinforce a real reaction, hook, or major scene transition.
- **Respect Safe Zones unconditionally:** Never place captions or callouts in the bottom ~465px, top ~235px, or right ~185px of a 1080×1920 canvas.
- **Keep compositions source-agnostic:** Always rely on `VideoSourceAdapter` (`<SmartCameraShort />`, `<GameplayCanvas />`) so switching a project from `single_track` to `multi_track` requires changing only `config.json`.
