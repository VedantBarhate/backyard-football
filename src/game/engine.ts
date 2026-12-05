import { BALL, KICK, MATCH, PITCH, PLAYER, SELECTION, SUBSTEPS, TICK_SECONDS } from './rules';

export type Side = 'blue' | 'red';
export type Phase = 'countdown' | 'playing' | 'goal' | 'full-time';
type Axis = -1 | 0 | 1;

export interface Input {
  x: Axis;
  y: Axis;
  shootHeld: boolean;
  shootReleased: boolean;
  switchPlayer: boolean;
}

export type Inputs = Record<Side, Input>;
export const IDLE_INPUT: Readonly<Input> = { x: 0, y: 0, shootHeld: false, shootReleased: false, switchPlayer: false };

interface Body {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

export interface Footballer extends Body {
  cooldown: number;
}

interface TeamControl {
  index: number;
  manualTicks: number;
  chargeTicks: number;
  discardShot: boolean;
}

export interface MatchState {
  phase: Phase;
  paused: boolean;
  clockTicks: number;
  phaseTicks: number;
  score: Record<Side, number>;
  lastGoal: Side | null;
  players: Record<Side, Footballer[]>;
  controls: Record<Side, TeamControl>;
  ball: Body;
}

const sides = ['blue', 'red'] as const;
const posts = [
  { x: 0, y: PITCH.goalTop }, { x: 0, y: PITCH.goalBottom },
  { x: PITCH.width, y: PITCH.goalTop }, { x: PITCH.width, y: PITCH.goalBottom },
];
const substepSeconds = TICK_SECONDS / SUBSTEPS;
const ballDrag = Math.exp(-BALL.drag * substepSeconds);
const playerDrag = Math.exp(-PLAYER.drag * TICK_SECONDS);

function kickoff(state: MatchState) {
  state.phase = 'countdown';
  state.phaseTicks = MATCH.kickoffTicks;
  Object.assign(state, kickoffPositions());
}

function kickoffPositions(): Pick<MatchState, 'players' | 'ball' | 'controls'> {
  const y = PITCH.height / 2;
  const spots = [[0.32, 0.5], [0.23, 0.23], [0.23, 0.77]];
  const lineup = (side: Side) => spots.map(([column, row]) => ({
    x: PITCH.width * (side === 'blue' ? column : 1 - column),
    y: PITCH.height * row,
    vx: 0, vy: 0, cooldown: 0,
  }));
  const control = (): TeamControl => ({ index: 0, manualTicks: 0, chargeTicks: 0, discardShot: false });
  return {
    players: { blue: lineup('blue'), red: lineup('red') },
    controls: { blue: control(), red: control() },
    ball: { x: PITCH.width / 2, y, vx: 0, vy: 0 },
  };
}

export function createMatch(): MatchState {
  return {
    phase: 'countdown', paused: false, clockTicks: MATCH.playTicks, phaseTicks: MATCH.kickoffTicks,
    score: { blue: 0, red: 0 }, lastGoal: null,
    ...kickoffPositions(),
  };
}

export function setPaused(state: MatchState, paused: boolean) {
  state.paused = paused;
  if (paused) clearShots(state);
}

export function clearShots(state: MatchState) {
  for (const side of sides) {
    state.controls[side].chargeTicks = 0;
    state.controls[side].discardShot = false;
  }
}

export function winner(state: MatchState): Side | 'draw' | null {
  if (state.phase !== 'full-time') return null;
  if (state.score.blue === state.score.red) return 'draw';
  return state.score.blue > state.score.red ? 'blue' : 'red';
}

function accelerate(player: Footballer, input: Input) {
  const magnitude = Math.hypot(input.x, input.y);
  if (!magnitude) {
    player.vx *= playerDrag;
    player.vy *= playerDrag;
    return;
  }
  const dx = input.x * PLAYER.speed / magnitude - player.vx;
  const dy = input.y * PLAYER.speed / magnitude - player.vy;
  const delta = Math.hypot(dx, dy);
  if (delta) {
    const fraction = Math.min(1, PLAYER.acceleration * TICK_SECONDS / delta);
    player.vx += dx * fraction;
    player.vy += dy * fraction;
  }
}

function kick(player: Footballer, ball: Body, side: Side, chargeTicks: number) {
  if (player.cooldown) return;
  const dx = ball.x - player.x;
  const dy = ball.y - player.y;
  const distance = Math.hypot(dx, dy);
  if (distance > KICK.range) return;
  const impulse = KICK.impulse + (KICK.maxImpulse - KICK.impulse) * chargeTicks / KICK.chargeTicks;
  ball.vx += (distance ? dx / distance : side === 'blue' ? 1 : -1) * impulse;
  ball.vy += (distance ? dy / distance : 0) * impulse;
  player.cooldown = KICK.cooldownTicks;
}

function updateSelection(players: Footballer[], control: TeamControl, ball: Body, input: Input) {
  if (input.switchPlayer) {
    control.index = (control.index + 1) % players.length;
    control.manualTicks = SELECTION.manualTicks;
    control.chargeTicks = 0;
    control.discardShot = input.shootHeld || input.shootReleased;
    return;
  }
  if (control.manualTicks > 0) control.manualTicks -= 1;
  if (control.manualTicks || input.shootHeld || input.shootReleased || control.chargeTicks) return;

  const distance = (player: Footballer) => Math.hypot(player.x - ball.x, player.y - ball.y);
  let closest = control.index;
  let bestDistance = distance(players[closest]);
  for (let index = 0; index < players.length; index += 1) {
    const candidate = distance(players[index]);
    if (candidate < bestDistance) {
      closest = index;
      bestDistance = candidate;
    }
  }
  if (bestDistance + SELECTION.margin < distance(players[control.index])) control.index = closest;
}

function updateShot(control: TeamControl, input: Input, player: Footballer, ball: Body, side: Side) {
  if (input.shootReleased) {
    if (!control.discardShot) kick(player, ball, side, control.chargeTicks);
    control.chargeTicks = 0;
    control.discardShot = false;
  }
  if (input.shootHeld) {
    if (!control.discardShot) control.chargeTicks = Math.min(control.chargeTicks + 1, KICK.chargeTicks);
  } else {
    control.chargeTicks = 0;
    control.discardShot = false;
  }
}

function limitBall(ball: Body) {
  const speed = Math.hypot(ball.vx, ball.vy);
  if (speed > BALL.speed) {
    ball.vx *= BALL.speed / speed;
    ball.vy *= BALL.speed / speed;
  }
}

function drift(body: Body) {
  body.x += body.vx * substepSeconds;
  body.y += body.vy * substepSeconds;
}

function constrain(body: Body, position: 'x' | 'y', velocity: 'vx' | 'vy', min: number, max: number, bounce: number) {
  if (body[position] < min) {
    body[position] = min;
    if (body[velocity] < 0) body[velocity] *= -bounce;
  } else if (body[position] > max) {
    body[position] = max;
    if (body[velocity] > 0) body[velocity] *= -bounce;
  }
}

function constrainPlayer(player: Footballer) {
  constrain(player, 'x', 'vx', PLAYER.radius, PITCH.width - PLAYER.radius, 0);
  constrain(player, 'y', 'vy', PLAYER.radius, PITCH.height - PLAYER.radius, 0);
}

export function predictMovement(player: Footballer, input: Input) {
  accelerate(player, input);
  for (let index = 0; index < SUBSTEPS; index += 1) {
    drift(player);
    constrainPlayer(player);
  }
}

function separatePlayers(first: Footballer, second: Footballer) {
  const dx = second.x - first.x;
  const dy = second.y - first.y;
  const distance = Math.hypot(dx, dy);
  const overlap = PLAYER.radius * 2 - distance;
  if (overlap <= 0) return;
  const nx = distance ? dx / distance : 1;
  const ny = distance ? dy / distance : 0;
  first.x -= nx * overlap / 2;
  first.y -= ny * overlap / 2;
  second.x += nx * overlap / 2;
  second.y += ny * overlap / 2;

  const impulse = ((first.vx - second.vx) * nx + (first.vy - second.vy) * ny) / 2;
  if (impulse > 0) {
    first.vx -= impulse * nx;
    first.vy -= impulse * ny;
    second.vx += impulse * nx;
    second.vy += impulse * ny;
  }
}

function bounceOff(ball: Body, x: number, y: number, radius: number, vx = 0, vy = 0) {
  const dx = ball.x - x;
  const dy = ball.y - y;
  const distance = Math.hypot(dx, dy);
  const contact = radius + BALL.radius;
  if (distance >= contact) return;
  const nx = distance ? dx / distance : 1;
  const ny = distance ? dy / distance : 0;
  ball.x = x + nx * contact;
  ball.y = y + ny * contact;
  const approach = (ball.vx - vx) * nx + (ball.vy - vy) * ny;
  if (approach < 0) {
    ball.vx -= (1 + BALL.bounce) * approach * nx;
    ball.vy -= (1 + BALL.bounce) * approach * ny;
  }
}

function goalCrossing(ball: Body, x: number, y: number): Side | null {
  // Score when the trailing edge clears the line and the center crosses between the posts.
  const left = -BALL.radius;
  const right = PITCH.width + BALL.radius;
  const line = x > left && ball.x <= left ? left : x < right && ball.x >= right ? right : null;
  if (line === null) return null;
  const crossingY = y + (ball.y - y) * (line - x) / (ball.x - x);
  if (crossingY <= PITCH.goalTop || crossingY >= PITCH.goalBottom) return null;
  return line === right ? 'blue' : 'red';
}

function moveWorld(ball: Body, players: Footballer[]): Side | null {
  for (let index = 0; index < SUBSTEPS; index += 1) {
    for (const player of players) drift(player);
    for (let first = 0; first < players.length; first += 1) {
      for (let second = first + 1; second < players.length; second += 1) {
        separatePlayers(players[first], players[second]);
      }
    }
    for (const player of players) constrainPlayer(player);

    const { x, y } = ball;
    drift(ball);
    for (const player of players) {
      bounceOff(ball, player.x, player.y, PLAYER.radius, player.vx, player.vy);
    }
    for (const post of posts) bounceOff(ball, post.x, post.y, PITCH.postRadius);
    constrain(ball, 'y', 'vy', BALL.radius, PITCH.height - BALL.radius, BALL.bounce);
    if (ball.y <= PITCH.goalTop || ball.y >= PITCH.goalBottom) {
      constrain(ball, 'x', 'vx', BALL.radius, PITCH.width - BALL.radius, BALL.bounce);
    }
    const goal = goalCrossing(ball, x, y);
    if (goal) return goal;

    limitBall(ball);
    ball.vx *= ballDrag;
    ball.vy *= ballDrag;
  }
  return null;
}

export function stepMatch(state: MatchState, inputs: Inputs) {
  if (state.paused || state.phase === 'full-time') return;
  if (state.phase !== 'playing') {
    state.phaseTicks -= 1;
    if (state.phaseTicks > 0) return;
    if (state.phase === 'goal') kickoff(state);
    else state.phase = 'playing';
    return;
  }

  for (const side of sides) {
    const team = state.players[side];
    const control = state.controls[side];
    const input = inputs[side];
    updateSelection(team, control, state.ball, input);
    for (const [index, player] of team.entries()) {
      if (player.cooldown > 0) player.cooldown -= 1;
      accelerate(player, index === control.index ? input : IDLE_INPUT);
    }
    updateShot(control, input, team[control.index], state.ball, side);
  }
  limitBall(state.ball);
  const goal = moveWorld(state.ball, [...state.players.blue, ...state.players.red]);
  if (goal) {
    state.score[goal] += 1;
    state.lastGoal = goal;
    state.phase = 'goal';
    state.phaseTicks = MATCH.goalTicks;
    clearShots(state);
  }
  state.clockTicks -= 1;
  if (state.clockTicks === 0) {
    state.phase = 'full-time';
    state.phaseTicks = 0;
    clearShots(state);
  }
}
