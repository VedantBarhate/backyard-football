import { describe, expect, it } from 'vitest';
import { createMatch } from '../src/game/engine';
import { PLAYER, TICK_SECONDS } from '../src/game/rules';
import { correctedPosition, reconcilePosition, SnapshotPlayback } from '../src/multiplayer/playback';

function stateAt(tick: number) {
  const state = createMatch();
  state.ball.x = 100 + tick * 3;
  return state;
}

function ballX(playback: SnapshotPlayback, now: number) {
  const sample = playback.sample(now);
  if (!sample) throw new Error('Expected a playback sample');
  return sample.from.ball.x + (sample.to.ball.x - sample.from.ball.x) * sample.alpha;
}

describe('guest snapshot playback', () => {
  it('advances monotonically at a bounded speed through jitter, a dropped snapshot, and a burst', () => {
    const arrivals = [[0, 0], [3, 74], [6, 114], [9, 196], [15, 264], [18, 305], [21, 410], [24, 410], [27, 479]];
    const playback = new SnapshotPlayback();
    let last = 100;
    let largestStep = 0;
    for (let frame = 0; frame <= 38; frame += 1) {
      const now = frame * TICK_SECONDS * 1000;
      while (arrivals.length && arrivals[0][1] <= now) {
        const [tick, receivedAt] = arrivals.shift()!;
        playback.push(tick, receivedAt, stateAt(tick));
      }
      const x = ballX(playback, now);
      expect(x).toBeGreaterThanOrEqual(last);
      largestStep = Math.max(largestStep, x - last);
      last = x;
    }
    expect(largestStep).toBeLessThanOrEqual(3.61);
    expect(last).toBeGreaterThan(175);
  });

  it('holds the newest position during a silence and clears old samples when rebuffering', () => {
    const playback = new SnapshotPlayback();
    playback.push(0, 0, stateAt(0));
    playback.push(3, 50, stateAt(3));
    playback.push(2, 65, stateAt(2));
    for (let frame = 0; frame <= 18; frame += 1) ballX(playback, frame * TICK_SECONDS * 1000);
    expect(ballX(playback, 400)).toBe(109);
    playback.push(36, 650, stateAt(36));
    expect(ballX(playback, 660)).toBe(208);
    playback.clear();
    expect(playback.sample(700)).toBeUndefined();
  });

  it('keeps a corrected local player continuous and settles without discarding new movement', () => {
    const visible = createMatch().players.red[0];
    const predicted = { ...visible, x: visible.x + 24 };
    const adjustment = reconcilePosition(visible, predicted, 100);
    expect(correctedPosition(predicted, adjustment, 100).x).toBeCloseTo(visible.x);
    const moving = { ...predicted, x: predicted.x + 9 };
    expect(correctedPosition(moving, adjustment, 137.5).x).toBeCloseTo(visible.x + 21);
    expect(correctedPosition(moving, adjustment, 175).x).toBe(moving.x);
    expect(reconcilePosition(visible, { ...visible, y: visible.y + 100 }, 100)).toBeUndefined();
    expect(correctedPosition({ ...moving, x: PLAYER.radius }, adjustment, 100).x).toBe(PLAYER.radius);
  });
});
