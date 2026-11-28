# Safe Zones, Aspect Ratios & Vertical Layouts

## Platform Safe Zones (Reference Canvas: 1080×1920)

Implemented in `src/remotion/utils/safe-zones.ts`:

| Profile | Top Inset | Bottom Inset | Left Inset | Right Inset | Protected UI Elements |
| :--- | :---: | :---: | :---: | :---: | :--- |
| `youtube_shorts` | 210 px | 430 px | 64 px | 170 px | Header tabs, channel/title bar, right action stack |
| `tiktok` | 230 px | 460 px | 64 px | 185 px | Following/For You bar, description/audio, right icons |
| `instagram_reels` | 220 px | 440 px | 64 px | 165 px | Camera header, caption/audio pill, right icons |
| `universal` *(recommended)* | **235 px** | **465 px** | **68 px** | **185 px** | Safe across all three platforms simultaneously |

Use `--props='{"showSafeZoneGuides":true}'` on `npx remotion still` or toggle `showSafeZoneGuides` in Remotion Studio to visualize the dashed safe-zone rectangle before final export.

## Single-Track Framing Checklist

When `source.mode === "single_track"`:
1. Measure `webcamBoundingBox` in raw source pixels (`x, y, width, height`).
2. Trim 6–12 px inside decorative stream borders if they contain cropped text or HUD badges.
3. Compute the normalized webcam span:
   - `camRightNorm = (webcam.x + webcam.width) / videoWidth`
   - `camBottomNorm = (webcam.y + webcam.height) / videoHeight`
4. Set `gameplayActionBox` outside the webcam rectangle so the webcam never appears twice:
   - **Top-left webcam:** set `gameplayActionBox.x >= camRightNorm + 0.01`.
   - **Top-right / bottom-right webcam:** set `gameplayActionBox.x + gameplayActionBox.width <= (webcam.x / videoWidth) - 0.01`.
   - **Bottom-left webcam:** keep `gameplayActionBox.x >= camRightNorm + 0.01` or raise `y` above the overlay.

## Built-In Vertical Templates

| Template | Layout Behavior | Best Use Case |
| :--- | :--- | :--- |
| `split-stack` | Top 36% framed creator facecam + bottom 64% action-centered gameplay; smoothly expands gameplay to 82% on `gameplay-expanded` cues while keeping facecam aspect-locked. | Commentary, storytelling, mysteries, tutorials, gaming reactions |
| `floating-cam` | Full-bleed vertical gameplay + rounded floating facecam card anchored in top-left safe zone. | Fast-paced FPS/action gameplay where full vertical sightlines matter |
| `cinema-crop` | Full-bleed vertical gameplay crop with gentle focus zoom on peaks. | Pure cinematics, highlight montages, or recordings without facecam |
