import type {
  AudioConfig,
  Callout,
  CameraCue,
  SfxCue,
  SfxType,
  TimelineSegment,
} from '../../src/shared/index.js';

export type AvailableSfxMap = Partial<Record<SfxType, string>>;

interface SfxCandidate {
  timeSec: number;
  type: SfxType;
  volume: number;
  durationSec: number;
  priority: number;
  reason: string;
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

/**
 * Schedules contextual, restrained sound effects:
 * - Soft `whoosh` on significant scene/context jumps (large cut >= 2.2s)
 * - Subtle `pop` or `impact` on high-intensity camera emphasis zooms
 * - `notification` / `pop` on graphic callout entrances
 *
 * Strictly enforces global cooldown (`sfxCooldownSec`) and per-minute budget (`maxSfxPerMinute`)
 * so SFX always support the narrative and never distract.
 */
export function generateSfxCues(params: {
  segments: TimelineSegment[];
  cameraCues: CameraCue[];
  callouts: Callout[];
  availableSfx: AvailableSfxMap;
  config: AudioConfig;
}): SfxCue[] {
  const { segments, cameraCues, callouts, availableSfx, config } = params;
  const totalDurationSec = segments[segments.length - 1]?.outputEndSec ?? 0;
  if (totalDurationSec <= 0.5) return [];

  const candidates: SfxCandidate[] = [];

  // 1. Graphic callout appearances (highest priority)
  for (const callout of callouts) {
    const type: SfxType = availableSfx.notification ? 'notification' : 'pop';
    if (!availableSfx[type]) continue;
    candidates.push({
      timeSec: round3(callout.startSec),
      type,
      volume: 0.34,
      durationSec: 0.45,
      priority: 95,
      reason: `Graphic callout entrance ("${callout.text}")`,
    });
  }

  // 2. High-intensity emphasis zooms / comic reactions
  for (const cue of cameraCues) {
    if (cue.kind === 'ken_burns') continue;
    if (cue.intensity < 0.55) continue;

    const type: SfxType =
      cue.intensity >= 0.78 && availableSfx.impact
        ? 'impact'
        : availableSfx.pop
          ? 'pop'
          : 'whoosh';
    if (!availableSfx[type]) continue;

    candidates.push({
      timeSec: round3(cue.startSec),
      type,
      volume: type === 'impact' ? 0.36 : 0.3,
      durationSec: 0.5,
      priority: 80 + Math.round(cue.intensity * 15),
      reason: `Emphasis ${cue.kind} (${cue.trigger})`,
    });
  }

  // 3. Major scene transitions (large skipped silence >= 2.2s)
  for (let i = 1; i < segments.length; i++) {
    const prev = segments[i - 1]!;
    const curr = segments[i]!;
    const skippedSec = curr.sourceStartSec - prev.sourceEndSec;
    if (skippedSec < 2.2) continue;
    if (!availableSfx.whoosh) continue;

    candidates.push({
      timeSec: round3(Math.max(0, curr.outputStartSec - 0.08)),
      type: 'whoosh',
      volume: 0.28,
      durationSec: 0.55,
      priority: 65 + Math.min(20, Math.round(skippedSec * 2)),
      reason: `Scene jump (${skippedSec.toFixed(1)}s pause removed)`,
    });
  }

  // Sort by priority descending, enforce cooldown & per-minute ceiling
  candidates.sort((a, b) => b.priority - a.priority);
  const maxCues = Math.max(1, Math.floor((totalDurationSec / 60) * config.maxSfxPerMinute));
  const accepted: SfxCue[] = [];

  for (const cand of candidates) {
    if (accepted.length >= maxCues) break;
    const src = availableSfx[cand.type];
    if (!src) continue;

    const tooClose = accepted.some(
      (existing) => Math.abs(existing.timeSec - cand.timeSec) < config.sfxCooldownSec,
    );
    if (tooClose) continue;

    accepted.push({
      id: `sfx-${String(accepted.length + 1).padStart(3, '0')}`,
      timeSec: cand.timeSec,
      type: cand.type,
      src,
      volume: cand.volume,
      durationSec: cand.durationSec,
      reason: cand.reason,
    });
  }

  return accepted
    .sort((a, b) => a.timeSec - b.timeSec)
    .map((cue, idx) => ({
      ...cue,
      id: `sfx-${String(idx + 1).padStart(3, '0')}`,
    }));
}
