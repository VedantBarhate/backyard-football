import { describe, expect, it } from 'vitest';
import { createMatch, IDLE_INPUT, setPaused, stepMatch, winner, type Inputs, type MatchState, type TeamSize } from '../src/game/engine';
import { createKeyboard } from '../src/game/keyboard';
import { BALL, KICK, MATCH, PITCH, PLAYER, SELECTION } from '../src/game/rules';

const idle: Inputs = { blue: IDLE_INPUT, red: IDLE_INPUT };
const right: Inputs = { ...idle, blue: { ...IDLE_INPUT, x: 1 } };
const shoot: Inputs = { ...idle, blue: { ...IDLE_INPUT, shootReleased: true } };
const charge: Inputs = { ...idle, blue: { ...IDLE_INPUT, shootHeld: true } };
const switchBlue: Inputs = { ...idle, blue: { ...IDLE_INPUT, switchPlayer: true } };

function advance(match: MatchState, ticks: number, inputs: Inputs = idle) {
  for (let tick = 0; tick < ticks; tick += 1) stepMatch(match, inputs);
}

function liveMatch(size: TeamSize = 1) {
  const match = createMatch(size);
  advance(match, MATCH.kickoffTicks);
  return match;
}

describe('football simulation', () => {
  it('normalizes diagonal acceleration and damps movement after release', () => {
    const straight = liveMatch();
    const diagonal = liveMatch();
    const start = { ...straight.players.blue[0] };
    advance(straight, 26, right);
    advance(diagonal, 26, { ...idle, blue: { ...IDLE_INPUT, x: 1, y: -1 } });
    expect(straight.players.blue[0].vx).toBeCloseTo(PLAYER.speed);
    expect(Math.hypot(diagonal.players.blue[0].vx, diagonal.players.blue[0].vy)).toBeCloseTo(PLAYER.speed);
    expect(Math.hypot(diagonal.players.blue[0].x - start.x, diagonal.players.blue[0].y - start.y))
      .toBeCloseTo(straight.players.blue[0].x - start.x);
    advance(straight, 18);
    expect(straight.players.blue[0].vx).toBeLessThan(PLAYER.speed * 0.05);
  });

  it('separates players and transfers contact momentum to the ball', () => {
    const match = liveMatch();
    Object.assign(match.players.blue[0], { x: 400, y: 135 });
    Object.assign(match.players.red[0], { x: 530, y: 135 });
    advance(match, 30, { ...right, red: { ...IDLE_INPUT, x: -1 } });
    expect(match.players.red[0].x - match.players.blue[0].x).toBeCloseTo(PLAYER.radius * 2);

    const dribble = liveMatch();
    Object.assign(dribble.players.blue[0], { x: dribble.ball.x - PLAYER.radius - BALL.radius - 3 });
    const start = dribble.ball.x;
    advance(dribble, 15, right);
    expect(dribble.ball.x).toBeGreaterThan(start + 12);
    expect(dribble.ball.vx).toBeGreaterThan(0);
    expect(dribble.ball.x - dribble.players.blue[0].x).toBeGreaterThanOrEqual(PLAYER.radius + BALL.radius - 0.001);
  });

  it('keeps players and the ball within the arcade walls', () => {
    const match = liveMatch();
    Object.assign(match.players.blue[0], { x: PLAYER.radius + 1 });
    advance(match, 22, { ...idle, blue: { ...IDLE_INPUT, x: -1 } });
    expect(match.players.blue[0].x).toBe(PLAYER.radius);
    expect(Math.abs(match.players.blue[0].vx)).toBe(0);

    Object.assign(match.ball, { x: PITCH.width - BALL.radius - 1, y: 50, vx: BALL.speed });
    advance(match, 2);
    expect(match.ball.vx).toBeLessThan(0);
    expect(match.ball.x).toBeLessThan(PITCH.width - BALL.radius);
    expect(match.score.blue).toBe(0);

    Object.assign(match.ball, { x: 500, y: BALL.radius + 1, vx: 0, vy: -BALL.speed });
    advance(match, 2);
    expect(match.ball.vy).toBeGreaterThan(0);
    expect(match.ball.y).toBeGreaterThan(BALL.radius);
  });

  it('bounds kicks by range, impulse, and cooldown', () => {
    const match = liveMatch();
    const player = match.players.blue[0];
    const placeBall = (offset: number, vx = 0) => Object.assign(match.ball, { x: player.x + offset, y: player.y, vx, vy: 0 });
    placeBall(KICK.range + 1);
    stepMatch(match, shoot);
    expect(match.ball.vx).toBe(0);
    expect(player.cooldown).toBe(0);

    placeBall(KICK.range - 1, BALL.speed / 2);
    stepMatch(match, shoot);
    expect(match.ball.vx).toBeGreaterThan(KICK.impulse);
    expect(match.ball.vx).toBeLessThanOrEqual(BALL.speed);
    expect(player.cooldown).toBe(KICK.cooldownTicks);

    placeBall(KICK.range - 1);
    advance(match, KICK.cooldownTicks - 1, shoot);
    expect(match.ball.vx).toBe(0);
    stepMatch(match, shoot);
    expect(match.ball.vx).toBeGreaterThan(0);
  });

  it('dissipates momentum after releasing the ball', () => {
    const match = liveMatch();
    Object.assign(match.ball, { x: 400, y: 85, vx: 240 });
    advance(match, 60);
    expect(match.ball.vx).toBeCloseTo(240 * Math.exp(-BALL.drag));
    expect(match.ball.x).toBeGreaterThan(400);
  });

  it.each(['blue', 'red'] as const)('counts a fast crossing for %s exactly once and resets after the goal', (side) => {
    const match = liveMatch();
    const blue = side === 'blue';
    Object.assign(match.ball, { x: blue ? PITCH.width - 9 : 9, vx: blue ? BALL.speed : -BALL.speed });
    stepMatch(match, idle);
    expect(blue ? match.ball.x > PITCH.width : match.ball.x < 0).toBe(true);
    expect(match.score[side]).toBe(0);
    stepMatch(match, idle);
    expect(match.score[side]).toBe(1);
    expect(match.lastGoal).toBe(side);
    expect(match.phase).toBe('goal');

    const remaining = match.clockTicks;
    advance(match, MATCH.goalTicks, right);
    expect(match.phase).toBe('countdown');
    expect(match.clockTicks).toBe(remaining);
    expect(match.ball).toEqual(createMatch().ball);
    expect(match.players).toEqual(createMatch().players);
    advance(match, MATCH.kickoffTicks, right);
    expect(match.players).toEqual(createMatch().players);
    expect(match.score).toEqual({ blue: blue ? 1 : 0, red: blue ? 0 : 1 });
  });

  it('deflects a high-speed shot off a post near the mouth', () => {
    const match = liveMatch();
    Object.assign(match.ball, { x: PITCH.width - 24, y: PITCH.goalTop + 4, vx: BALL.speed });
    advance(match, 3);
    expect(match.ball.vx).toBeLessThan(0);
    expect(match.ball.vy).toBeGreaterThan(0);
    expect(match.phase).toBe('playing');
    expect(match.score.blue).toBe(0);
  });

  it('freezes the countdown and play on pause and ignores controls during countdown', () => {
    const match = createMatch();
    setPaused(match, true);
    const initial = structuredClone(match);
    advance(match, 240, right);
    expect(match).toEqual(initial);
    setPaused(match, false);
    advance(match, MATCH.kickoffTicks, right);
    expect(match.phase).toBe('playing');
    expect(match.players).toEqual(initial.players);
    expect(match.clockTicks).toBe(MATCH.playTicks);
    advance(match, 10, right);
    setPaused(match, true);
    const paused = structuredClone(match);
    advance(match, 120, shoot);
    expect(match).toEqual(paused);
    setPaused(match, false);
    stepMatch(match, right);
    expect(match.clockTicks).toBe(paused.clockTicks - 1);
  });

  it('ends exactly at full time with the correct winner or draw', () => {
    const tied = liveMatch();
    advance(tied, MATCH.playTicks - 1);
    expect(winner(tied)).toBeNull();
    stepMatch(tied, idle);
    expect(tied.clockTicks).toBe(0);
    expect(tied.phase).toBe('full-time');
    expect(winner(tied)).toBe('draw');
    const finished = structuredClone(tied);
    advance(tied, 600, right);
    expect(tied).toEqual(finished);

    const lastShot = liveMatch();
    lastShot.clockTicks = 1;
    Object.assign(lastShot.ball, { x: -BALL.radius + 1, vx: -BALL.speed });
    stepMatch(lastShot, idle);
    expect(lastShot.phase).toBe('full-time');
    expect(winner(lastShot)).toBe('red');
  });

  it('replays identical input with identical results', () => {
    function replay() {
      const match = liveMatch();
      advance(match, 31, { ...right, red: { ...IDLE_INPUT, y: -1 } });
      stepMatch(match, shoot);
      advance(match, 300);
      return match;
    }
    expect(replay()).toEqual(replay());
  });
});

describe('team selection and shooting', () => {
  it('selects the closest teammate and keeps a manual switch for its full window', () => {
    const match = liveMatch(3);
    expect(match.players.blue).toHaveLength(3);
    expect(match.players.red).toHaveLength(3);
    const near = match.players.blue[1];
    Object.assign(match.ball, { x: near.x + 55, y: near.y });
    stepMatch(match, idle);
    expect(match.controls.blue.index).toBe(1);

    stepMatch(match, switchBlue);
    expect(match.controls.blue.index).toBe(2);
    const initial = match.players.blue.map(({ x }) => x);
    advance(match, SELECTION.manualTicks - 1, right);
    expect(match.controls.blue.index).toBe(2);
    expect(match.players.blue[2].x).toBeGreaterThan(initial[2]);
    expect(match.players.blue[1].x).toBe(initial[1]);
    stepMatch(match, idle);
    expect(match.controls.blue.index).toBe(1);
  });

  it('does not switch for a small distance advantage', () => {
    const match = liveMatch(3);
    const first = match.players.blue[0];
    const second = match.players.blue[1];
    Object.assign(match.ball, { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 - 3 });
    advance(match, 5);
    expect(match.controls.blue.index).toBe(0);
  });

  it('charges on hold and releases one stronger bounded shot', () => {
    const tap = liveMatch();
    const charged = liveMatch();
    for (const match of [tap, charged]) {
      match.ball.x = match.players.blue[0].x + KICK.range - 1;
    }
    advance(charged, KICK.chargeTicks + 20, charge);
    expect(charged.ball.vx).toBe(0);
    expect(charged.controls.blue.chargeTicks).toBe(KICK.chargeTicks);
    stepMatch(tap, shoot);
    stepMatch(charged, shoot);
    expect(charged.ball.vx).toBeGreaterThan(tap.ball.vx + 150);
    expect(charged.ball.vx).toBeLessThanOrEqual(BALL.speed);
    expect(charged.controls.blue.chargeTicks).toBe(0);
    stepMatch(charged, idle);
    expect(charged.players.blue[0].cooldown).toBe(KICK.cooldownTicks - 1);
  });

  it('cancels a held shot when switching to a different player', () => {
    const match = liveMatch(3);
    advance(match, 18, charge);
    stepMatch(match, { ...idle, blue: { ...charge.blue, switchPlayer: true } });
    const teammate = match.players.blue[1];
    expect(match.controls.blue.index).toBe(1);
    expect(match.controls.blue.chargeTicks).toBe(0);
    Object.assign(match.ball, { x: teammate.x + KICK.range - 1, y: teammate.y });
    stepMatch(match, shoot);
    expect(match.ball.vx).toBe(0);
    stepMatch(match, shoot);
    expect(match.ball.vx).toBeGreaterThan(0);
  });

  it('restores both three-player formations after a goal', () => {
    const match = liveMatch(3);
    stepMatch(match, switchBlue);
    Object.assign(match.ball, { x: PITCH.width + BALL.radius - 1, vx: BALL.speed });
    stepMatch(match, idle);
    advance(match, MATCH.goalTicks);
    expect(match.phase).toBe('countdown');
    expect(match.players).toEqual(createMatch(3).players);
    expect(match.controls).toEqual(createMatch(3).controls);
    expect(match.score.blue).toBe(1);
  });
});

describe('local keyboard controls', () => {
  it('samples each player independently, emits shot releases and switches once, and clears held inputs', () => {
    const keyboard = createKeyboard();
    keyboard.press('KeyD', false);
    keyboard.press('ArrowUp', false);
    keyboard.press('Space', false);
    keyboard.press('Enter', false);
    expect(keyboard.sample()).toEqual({ blue: { ...IDLE_INPUT, x: 1, shootHeld: true }, red: { ...IDLE_INPUT, y: -1, shootHeld: true } });
    keyboard.press('Space', true);
    keyboard.press('Enter', true);
    keyboard.press('KeyQ', false);
    keyboard.press('ShiftRight', false);
    keyboard.release('Enter');
    expect(keyboard.sample()).toEqual({ blue: { ...IDLE_INPUT, x: 1, shootHeld: true, switchPlayer: true }, red: { ...IDLE_INPUT, y: -1, shootReleased: true, switchPlayer: true } });
    keyboard.press('KeyQ', true);
    const next = keyboard.sample();
    expect(next.blue.switchPlayer).toBe(false);
    expect(next.red.shootReleased).toBe(false);
    keyboard.clear();
    expect(keyboard.sample()).toEqual(idle);
  });
});
