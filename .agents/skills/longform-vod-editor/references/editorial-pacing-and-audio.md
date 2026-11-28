# Editorial Pacing, Camera Physics & Audio Mixing Reference

## Pacing Calibration Guidelines

| Content Style | `silenceThresholdDb` | `minSilenceDurationSec` | `paddingBeforeMs` / `paddingAfterMs` | `jCutMs` / `lCutMs` |
| :--- | :---: | :---: | :---: | :---: |
| High-energy gameplay / stream | `-34` | `0.50` | `160 / 200` | `140 / 120` |
| Storytelling / commentary VOD | `-36` | `0.60` | `180 / 220` | `150 / 130` |
| Calm tutorial / walkthrough | `-38` | `0.75` | `200 / 240` | `120 / 100` |

## Camera Physics Presets (`src/remotion/utils/motion.ts`)

| Easing Token | Physics Config | Visual Feel |
| :--- | :--- | :--- |
| `spring_smooth` | `damping: 24, stiffness: 120, mass: 0.95, overshootClamping: true` | Organic cinema push-in, zero rubbery bounce |
| `spring_snappy` | `damping: 22, stiffness: 190, mass: 0.85, overshootClamping: true` | Punchy reaction zoom without overshooting |
| `bezier_ease_in_out` | `cubic-bezier(0.22, 1, 0.36, 1)` | Smooth editorial easing |
| `ken_burns_smooth` | Bell-shaped slow ramp (`1.0 → 1.045 → 1.0`) | Subtle retention motion during long explanations |

## Audio Engineering Hierarchy

1. **Voice (`-14 LUFS`):** Measured via FFmpeg `loudnorm` first pass and rendered to `public/media/voice-normalized.m4a` when `normalizeVoiceTrack: true`. Fallback applies clamped gain (`voiceGainDb`) in Remotion.
2. **Contextual SFX (`/assets/sfx`):** Auto-discovered by prefix (`whoosh`, `pop`, `impact`, `riser`, `notification`), staged to `public/assets/sfx/`, capped by `sfxCooldownSec` and `maxSfxPerMinute`.
3. **Background Music (`/assets/music`):** Looped via `<BackgroundMusicDucking />` with per-frame `evaluateDuckingVolume()` smooth attack/release ramps around `speechIntervals`.
