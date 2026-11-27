import type {
  CameraConfig,
  CameraCue,
  CameraCueKind,
  CameraTrigger,
  MediaSource,
  TimelineSegment,
  WordTiming,
} from '../../src/shared/index.js';
import { createVideoSourceAdapter } from '../../src/shared/index.js';
import type { EnergySample } from '../audio-analyzer.js';
import { mapSourceTimeToOutputTime } from './pacing.js';

interface CameraCandidate {
  timeSec: number;
  durationSec: number;
  score: number;
  intensity: number;
  trigger: CameraTrigger;
  preferredKind: CameraCueKind;
  reason: string;
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

const REACTION_REGEX =
  /\b(espera|imposible|brutal|locura|cuidado|que|qué|como|cómo|jaja|jajaja|ostia|madre|nunca|no|wait|what|insane|impossible|clutch|wow|omg|bro|haha)\b/i;

const DIRECT_ADDRESS_REGEX =
  /\b(chicos|gente|escucha|escuchad|mirad|mira|fijaos|suscríbete|comenta|chat|guys|listen|look|watch)\b/i;

/**
 * Generates moderated, narrative-driven camera directives:
 * - Enforces strict cooldowns and per-minute zoom budgets to prevent zoom fatigue.
 * - Triggers webcam focus only on vocal energy spikes, punchlines, reactions, or direct audience address.
 * - Uses multi_track fullscreen/PiP/split-screen natively when available, and resolution-safe
 *   zoom_webcam in single_track mode via VideoSourceAdapter.
 * - Adds subtle Ken Burns micro-motion on calm explanation segments (> 7s without zooms).
 */
export function generateCameraCues(params: {
  source: MediaSource;
  segments: TimelineSegment[];
  energyTimeline: EnergySample[];
  medianEnergyDb: number;
  words: WordTiming[];
  config: CameraConfig;
}): CameraCue[] {
  const { source, segments, energyTimeline, medianEnergyDb, words, config } = params;
  const adapter = createVideoSourceAdapter(source);
  const totalDurationSec = segments[segments.length - 1]?.outputEndSec ?? 0;
  if (totalDurationSec <= 1) return [];

  const facecamCenter = adapter.getFacecamCenterPoint();
  const candidates: CameraCandidate[] = [];

  // 1. Vocal intensity peak candidates from FFmpeg energy profile
  for (const sample of energyTimeline) {
    const deltaDb = sample.rmsDb - medianEnergyDb;
    if (deltaDb < config.reactionEnergyDeltaDb) continue;

    const outTime = mapSourceTimeToOutputTime(sample.timeSec, segments);
    if (outTime === null) continue;

    const normalizedIntensity = Math.min(1, Math.max(0.35, (deltaDb - config.reactionEnergyDeltaDb + 2) / 10));
    const preferredKind: CameraCueKind =
      adapter.capabilities.supportsFullscreenFacecam &&
      config.allowMultiTrackFullscreen &&
      normalizedIntensity >= 0.72
        ? 'fullscreen_facecam'
        : adapter.capabilities.supportsDynamicPip
          ? 'pip_emphasized'
          : 'zoom_webcam';

    candidates.push({
      timeSec: Math.max(0, outTime - 0.25),
      durationSec: normalizedIntensity >= 0.7 ? 2.8 : 2.2,
      score: 60 + deltaDb * 4,
      intensity: round3(normalizedIntensity),
      trigger: normalizedIntensity >= 0.7 ? 'reaction' : 'vocal_peak',
      preferredKind,
      reason: `Vocal energy peak (+${deltaDb.toFixed(1)} dB over median)`,
    });
  }

  // 2. Narrative/transcript cues (punchlines, direct address, hooks)
  for (let i = 0; i < words.length; i++) {
    const w = words[i]!;
    if (REACTION_REGEX.test(w.word) || /[!?¡¿]$/.test(w.word)) {
      const preferredKind: CameraCueKind =
        adapter.capabilities.supportsFullscreenFacecam && config.allowMultiTrackFullscreen
          ? 'fullscreen_facecam'
          : 'zoom_webcam';
      candidates.push({
        timeSec: Math.max(0, w.startSec - 0.2),
        durationSec: 2.4,
        score: 72 + (w.isEmphasis ? 14 : 0),
        intensity: w.isEmphasis ? 0.78 : 0.58,
        trigger: w.word.includes('?') ? 'punchline' : 'reaction',
        preferredKind,
        reason: `Expressive phrase detected ("${w.word}")`,
      });
    } else if (DIRECT_ADDRESS_REGEX.test(w.word)) {
      const preferredKind: CameraCueKind =
        adapter.capabilities.supportsTrueSplitScreen && config.allowMultiTrackSplitScreen
          ? 'split_screen'
          : adapter.capabilities.supportsDynamicPip
            ? 'pip_emphasized'
            : 'zoom_webcam';
      candidates.push({
        timeSec: Math.max(0, w.startSec - 0.15),
        durationSec: 3.0,
        score: 68,
        intensity: 0.55,
        trigger: 'direct_address',
        preferredKind,
        reason: `Direct audience address ("${w.word}")`,
      });
    }
  }

  // 3. Greedy selection sorted by editorial score, enforcing cooldown & per-minute zoom budget
  candidates.sort((a, b) => b.score - a.score);
  const maxZoomCues = Math.max(1, Math.floor((totalDurationSec / 60) * config.maxZoomsPerMinute));
  const selectedZooms: CameraCue[] = [];

  for (const cand of candidates) {
    if (selectedZooms.length >= maxZoomCues) break;

    const startSec = round3(Math.max(0.4, cand.timeSec));
    const endSec = round3(Math.min(totalDurationSec - 0.2, startSec + cand.durationSec));
    if (endSec - startSec < 1.2) continue;

    // Moderation rule: enforce cooldown against all already-selected camera zooms
    const violatesCooldown = selectedZooms.some(
      (existing) =>
        startSec < existing.endSec + config.zoomCooldownSec &&
        endSec + config.zoomCooldownSec > existing.startSec,
    );
    if (violatesCooldown) continue;

    const resolvedKind = adapter.resolveCameraCueKind(cand.preferredKind);
    const rawScale = 1.22 + cand.intensity * (config.singleTrackMaxZoom - 1.22);
    const targetScale = round3(adapter.clampZoomScale(rawScale, config.singleTrackMaxZoom));

    selectedZooms.push({
      id: `cam-${String(selectedZooms.length + 1).padStart(3, '0')}`,
      startSec,
      endSec,
      kind: resolvedKind,
      intensity: cand.intensity,
      targetScale,
      focusPoint: facecamCenter,
      easing: cand.intensity >= 0.72 ? 'spring_snappy' : 'spring_smooth',
      trigger: cand.trigger,
      reason: cand.reason,
    });
  }

  selectedZooms.sort((a, b) => a.startSec - b.startSec);

  // 4. Subtle Ken Burns micro-movement on long calm stretches (> 7.5s without zooms)
  const kenBurnsCues: CameraCue[] = [];
  const gaps: Array<{ start: number; end: number }> = [];
  let cursor = 0;

  for (const cue of selectedZooms) {
    if (cue.startSec - cursor >= 7.5) {
      gaps.push({ start: cursor + 0.6, end: cue.startSec - 0.6 });
    }
    cursor = Math.max(cursor, cue.endSec);
  }
  if (totalDurationSec - cursor >= 7.5) {
    gaps.push({ start: cursor + 0.6, end: totalDurationSec - 0.6 });
  }

  for (const gap of gaps) {
    const dur = Math.min(8.0, gap.end - gap.start);
    if (dur < 4.5) continue;
    kenBurnsCues.push({
      id: `cam-kb-${String(kenBurnsCues.length + 1).padStart(3, '0')}`,
      startSec: round3(gap.start),
      endSec: round3(gap.start + dur),
      kind: 'ken_burns',
      intensity: 0.25,
      targetScale: round3(config.kenBurnsScale),
      focusPoint: { x: 0.5, y: 0.5 },
      easing: 'ken_burns_smooth',
      trigger: 'explanation',
      reason: 'Subtle Ken Burns micro-motion during calm gameplay/explanation stretch',
    });
  }

  // Merge and re-number chronologically
  return [...selectedZooms, ...kenBurnsCues]
    .sort((a, b) => a.startSec - b.startSec)
    .map((cue, idx) => ({
      ...cue,
      id: `cam-${String(idx + 1).padStart(3, '0')}`,
    }));
}
