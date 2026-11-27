# Background Music Library (`/assets/music`)

Place royalty-free background music tracks (`.wav`, `.mp3`, `.ogg`, `.m4a`) in this folder.

- Set `audio.backgroundMusicPath` in `config.json` (e.g. `"assets/music/lofi-beat.mp3"`) to pick a specific track.
- If `audio.backgroundMusicPath` is omitted, the pipeline automatically picks the first audio file found in this directory.
- `<BackgroundMusicDucking />` loops the track automatically and ducks its volume dynamically (`musicBaseVolumeDb` → `musicDuckedVolumeDb`) whenever the creator speaks.

Run `npm run setup:demo` to synthesize a starter ambient bed (`chill-synth-bed.wav`).
