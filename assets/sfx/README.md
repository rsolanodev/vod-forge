# Local Sound Effects Library (`/assets/sfx`)

Place your custom `.wav`, `.mp3`, `.ogg`, or `.m4a` sound effects in this directory.

The editorial SFX director automatically discovers files matching these semantic prefixes:

| Filename prefix | Editorial trigger |
| :--- | :--- |
| `whoosh.*` (e.g. `whoosh.wav`, `whoosh-soft.mp3`) | Major scene jumps / large silence cuts |
| `pop.*` (e.g. `pop.wav`, `pop-bubble.mp3`) | Fast emphasis zooms, comic reactions |
| `impact.*` (e.g. `impact.wav`, `impact-sub.mp3`) | High-intensity reaction peaks |
| `riser.*` (e.g. `riser.wav`) | Suspense / tension build-ups |
| `notification.*` (e.g. `notification.wav`) | Graphic callout / hook banner entrances |

Run `npm run setup:demo` at any time to generate clean starter `.wav` files automatically using FFmpeg, or replace them with your own licensed commercial SFX pack.
