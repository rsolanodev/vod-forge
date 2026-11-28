# Single-Track vs Multi-Track Source Configuration

`VideoSourceAdapter` (`src/shared/video-source-adapter.ts`) exposes uniform capabilities to `<SmartCamera />`, `<GameplayCanvas />`, and `<VoiceAudioLayer />`.

## Mode Comparison

| Capability | `mode: "single_track"` | `mode: "multi_track"` |
| :--- | :--- | :--- |
| Input files | 1 merged `.mp4` (`videoPath`) | `gameplayVideoPath` + `facecamVideoPath` (+ optional `micAudioPath`, `gameAudioPath`) |
| Webcam focus in 16:9 | Clamped smooth `zoom_webcam` (capped at `singleTrackMaxZoom`) | Native `fullscreen_facecam`, animated `pip_emphasized`, or `split_screen` |
| Vertical 9:16 top panel | Cropped from `webcamBoundingBox` | Native HD `facecam` stream (zero crop upscaling) |
| Audio source | Merged audio (normalized via FFmpeg `-14 LUFS`) | Isolated `micAudioPath` normalized to `-14 LUFS` + separate balanced `gameAudioPath` |

## Migrating a Project from `single_track` to `multi_track`

Only `config.json` changes — zero Remotion composition edits required:

```json
{
  "source": {
    "mode": "multi_track",
    "gameplayVideoPath": "input/gameplay.mp4",
    "facecamVideoPath": "input/facecam.mp4",
    "micAudioPath": "input/mic.wav",
    "gameAudioPath": "input/game.wav",
    "defaultPipBox": { "x": 0.75, "y": 0.68, "width": 0.22, "height": 0.26 },
    "gameplayActionBox": { "x": 0.18, "y": 0.08, "width": 0.64, "height": 0.84 }
  }
}
```
