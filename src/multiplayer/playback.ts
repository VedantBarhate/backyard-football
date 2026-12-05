import { type Footballer, type MatchState } from '../game/engine';
import { PITCH, PLAYER, TICK_SECONDS } from '../game/rules';

const TICK_MS = TICK_SECONDS * 1000;
const BUFFER_MS = 116;
const REBUFFER_MS = 500;
const CAPACITY = 12;
const CORRECTION_MS = 75;
const MAX_CORRECTION = 72;

interface Snapshot {
  tick: number;
  receivedAt: number;
  state: MatchState;
}

export class SnapshotPlayback {
  private frames: Snapshot[] = [];
  private cursor: number | undefined;
  private lastFrame: number | undefined;

  clear() {
    this.frames = [];
    this.cursor = undefined;
    this.lastFrame = undefined;
  }

  push(tick: number, receivedAt: number, state: MatchState) {
    const last = this.frames.at(-1);
    if (last && tick <= last.tick) return;
    if (last && receivedAt - last.receivedAt > REBUFFER_MS) this.clear();
    this.frames.push({ tick, receivedAt, state });
    if (this.frames.length > CAPACITY) this.frames.shift();
  }

  sample(now: number): { from: MatchState; to: MatchState; alpha: number } | undefined {
    const newest = this.frames.at(-1);
    if (!newest) return;

    const elapsed = Math.max(0, Math.min(100, now - (this.lastFrame ?? now))) / TICK_MS;
    const target = newest.tick + (Math.max(0, now - newest.receivedAt) - BUFFER_MS) / TICK_MS;
    const nominal = (this.cursor ?? target) + elapsed;
    // Adjust playback speed without jumping backward when a packet arrives late or in a burst.
    const drift = Math.max(-elapsed * 0.2, Math.min(elapsed * 0.2, (target - nominal) * 0.15));
    const tick = Math.min(newest.tick, nominal + drift);
    this.cursor = tick;
    this.lastFrame = now;

    const after = this.frames.findIndex((frame) => frame.tick >= tick);
    const to = this.frames[after < 0 ? this.frames.length - 1 : after];
    const from = this.frames[Math.max(0, after - 1)] ?? to;
    const alpha = from === to ? 0 : (tick - from.tick) / (to.tick - from.tick);
    return { from: from.state, to: to.state, alpha };
  }
}

export interface PositionCorrection {
  x: number;
  y: number;
  at: number;
}

export function reconcilePosition(visible: Footballer, predicted: Footballer, now: number): PositionCorrection | undefined {
  const x = visible.x - predicted.x;
  const y = visible.y - predicted.y;
  if (Math.hypot(x, y) <= MAX_CORRECTION) return { x, y, at: now };
}

export function correctedPosition(player: Footballer, correction: PositionCorrection | undefined, now: number): Footballer {
  if (!correction) return player;
  const remainder = 1 - Math.min(1, Math.max(0, now - correction.at) / CORRECTION_MS);
  return {
    ...player,
    x: Math.max(PLAYER.radius, Math.min(PITCH.width - PLAYER.radius, player.x + correction.x * remainder)),
    y: Math.max(PLAYER.radius, Math.min(PITCH.height - PLAYER.radius, player.y + correction.y * remainder)),
  };
}
