# Narrative Extraction & Pacing Heuristics

## Choosing `extractionMode`

| Mode | When to Use | Behavior |
| :--- | :--- | :--- |
| `narrative-arc` | Long videos (> 90s) with a beginning-to-end journey, quest, tutorial, or multi-step story | Extracts a 3-act condensed Short (45–58s): **Act 1 Hook (0–4s)** anchored to the true intro premise + **Act 2 Progression Beats** sampled chronologically across chapters + **Act 3 Climax/Payoff** from the final act. |
| `contiguous-window` | Short clips, single-round clutches, or comedy sketches where one continuous 30–58s moment tells the entire story | Sliding-window scorer maximizing opening 3s hook, vocal energy, hook keywords, and speech cadence. |

## Tuning Hooks, Progression & Climax

In `config.json`:
- **`title`:** Write a punchy, premise-focused project title (e.g., `"Secret Vault + Free Vehicle"`). The narrative extractor automatically uses meaningful title tokens to identify the opening premise and climax reveal without channel-specific hardcoding.
- **`shorts.hookHeadlineOverride`:** Optional crisp display headline (<= 36 chars) rendered in the opening `hook-banner` card (0.15s–3.8s).
- **`shorts.progressionKeywords`:** Add domain-specific high-value nouns (clues, codes, locations, milestones, mechanics) to prioritize informative beats over travel or small talk.
- **`shorts.hookKeywords`:** Words that signal emotional peaks, surprises, or direct audience hooks.

## Caption & Audio Calibration

- **Word-level chunks:** `minWordsPerChunk: 2`, `maxWordsPerChunk: 4` with active-word spring pop (`1.09x`) and generous spacing (`24px` gap) so thick strokes never collide.
- **Voice normalization:** Keep `audio.normalizeVoiceTrack: true` and `targetVoiceLufs: -14` (YouTube Shorts / Reels / TikTok standard).
- **Auto-ducking:** `musicBaseVolumeDb: -18` (pauses) and `musicDuckedVolumeDb: -32` (speech) with `attackMs: 120`, `releaseMs: 450`.
- **SFX restraint:** Keep `sfxCooldownSec >= 5.0` and `maxSfxPerMinute <= 5`. Let the opening hook use a measured `impact` (`volume ~0.35`) and reserve `whoosh`/`pop` strictly for major scene jumps or genuine reaction zooms.
