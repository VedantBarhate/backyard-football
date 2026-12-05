import { createMatch, type Input, type MatchState, type Phase, type Side } from '../game/engine';
import { KICK, MATCH, PITCH, TEAM_SIZE } from '../game/rules';

export const PROTOCOL = 2;
export const INPUT_HZ = 30;
export const SNAPSHOT_HZ = 20;
export const RELIABLE_SNAPSHOT_HZ = 15;
export const INPUT_TTL_MS = 300;
export const MAX_INPUT_AGE = 120;
export const MAX_ACTION_AGE = 60;

type Pose = [number, number, number, number];
type Pair = [number, number];
type WireInput = [Input['x'], Input['y'], boolean, boolean, boolean];
type Frame = {
  phase: Phase; clock: number; countdown: number; paused: boolean; goal: Side | null;
  score: Pair; active: Pair; charge: Pair; blue: Pose[]; red: Pose[]; ball: Pose;
};

export type FootballPacket = { v: typeof PROTOCOL } & (
  | { t: 'hello'; link: string; echo: string | null }
  | { t: 'sync'; epoch: string; replaces: string | null; host: string; guest: string; tick: number; frame: Frame }
  | { t: 'ack'; epoch: string }
  | { t: 'input'; epoch: string; seq: number; at: number; input: WireInput }
  | { t: 'state'; epoch: string; seq: number; tick: number; ack: number; frame: Frame }
);

const idPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const phases = new Set<string>(['countdown', 'playing', 'goal', 'full-time']);

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function id(value: unknown): value is string {
  return typeof value === 'string' && idPattern.test(value);
}

function numberIn(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
}

function integer(value: unknown, max = 1_000_000_000): value is number {
  return numberIn(value, 0, max) && Number.isInteger(value);
}

function pose(value: unknown): value is Pose {
  return Array.isArray(value) && value.length === 4 && numberIn(value[0], -40, PITCH.width + 40)
    && numberIn(value[1], -40, PITCH.height + 40) && numberIn(value[2], -2500, 2500) && numberIn(value[3], -2500, 2500);
}

function pair(value: unknown, max: number): value is Pair {
  return Array.isArray(value) && value.length === 2 && integer(value[0], max) && integer(value[1], max);
}

function roster(value: unknown): value is Pose[] {
  return Array.isArray(value) && value.length === TEAM_SIZE && value.every(pose);
}

function frame(value: unknown): value is Frame {
  return record(value) && typeof value.phase === 'string' && phases.has(value.phase)
    && integer(value.clock, MATCH.playTicks) && integer(value.countdown, value.phase === 'full-time' ? MATCH.resultTicks : MATCH.kickoffTicks)
    && typeof value.paused === 'boolean' && (value.goal === null || value.goal === 'blue' || value.goal === 'red')
    && pair(value.score, MATCH.playTicks) && pair(value.active, TEAM_SIZE - 1) && pair(value.charge, KICK.chargeTicks)
    && roster(value.blue) && roster(value.red) && pose(value.ball);
}

function axis(value: unknown): value is Input['x'] {
  return value === -1 || value === 0 || value === 1;
}

function wireInput(value: unknown): value is WireInput {
  return Array.isArray(value) && value.length === 5 && axis(value[0]) && axis(value[1])
    && [value[2], value[3], value[4]].every((flag) => typeof flag === 'boolean');
}

export function readPacket(value: unknown): FootballPacket | null {
  if (!record(value) || value.v !== PROTOCOL) return null;
  const { t, epoch, replaces, link, echo, host, guest, tick, seq, ack, at, input } = value;
  if (t === 'hello' && id(link) && (echo === null || id(echo))) return { v: PROTOCOL, t, link, echo };
  if (!id(epoch)) return null;
  if (t === 'ack') return { v: PROTOCOL, t, epoch };
  if (t === 'sync' && (replaces === null || id(replaces)) && id(host) && id(guest) && integer(tick) && frame(value.frame)) {
    return { v: PROTOCOL, t, epoch, replaces, host, guest, tick, frame: value.frame };
  }
  if (t === 'state' && integer(seq) && integer(tick) && integer(ack) && frame(value.frame)) {
    return { v: PROTOCOL, t, epoch, seq, tick, ack, frame: value.frame };
  }
  if (t === 'input' && integer(seq) && integer(at) && wireInput(input) && Object.keys(value).length === 6) {
    return { v: PROTOCOL, t, epoch, seq, at, input };
  }
  return null;
}

export function packInput(input: Input): WireInput {
  return [input.x, input.y, input.shootHeld, input.shootReleased, input.switchPlayer];
}

export function unpackInput([x, y, shootHeld, shootReleased, switchPlayer]: WireInput): Input {
  return { x, y, shootHeld, shootReleased, switchPlayer };
}

function packBody({ x, y, vx, vy }: MatchState['ball']): Pose {
  return [rounded(x), rounded(y), rounded(vx), rounded(vy)];
}

function rounded(value: number) { return Math.round(value * 10) / 10; }

function unpackBody([x, y, vx, vy]: Pose) {
  return { x, y, vx, vy };
}

export function packFrame(match: MatchState): Frame {
  return {
    phase: match.phase, clock: match.clockTicks, countdown: match.phaseTicks, paused: match.paused, goal: match.lastGoal,
    score: [match.score.blue, match.score.red], active: [match.controls.blue.index, match.controls.red.index],
    charge: [match.controls.blue.chargeTicks, match.controls.red.chargeTicks],
    blue: match.players.blue.map(packBody), red: match.players.red.map(packBody), ball: packBody(match.ball),
  };
}

export function unpackFrame(frame: Frame): MatchState {
  const match = createMatch();
  match.phase = frame.phase;
  match.clockTicks = frame.clock;
  match.phaseTicks = frame.countdown;
  match.paused = frame.paused;
  match.lastGoal = frame.goal;
  [match.score.blue, match.score.red] = frame.score;
  [match.controls.blue.index, match.controls.red.index] = frame.active;
  [match.controls.blue.chargeTicks, match.controls.red.chargeTicks] = frame.charge;
  match.players.blue = frame.blue.map((body) => ({ ...unpackBody(body), cooldown: 0 }));
  match.players.red = frame.red.map((body) => ({ ...unpackBody(body), cooldown: 0 }));
  match.ball = unpackBody(frame.ball);
  return match;
}
