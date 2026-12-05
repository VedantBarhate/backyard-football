import type { MatchState, Side } from './engine';
import { BALL, KICK, PITCH, PLAYER } from './rules';

export const PITCH_MARGIN = 36;
export const BOARD = { width: PITCH.width + 2 * PITCH_MARGIN, height: PITCH.height + 2 * PITCH_MARGIN };
export const PLAYER_COLOR = { blue: '#69aaff', red: '#ff857d' } as const;

function circle(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, color: string) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, 2 * Math.PI);
  ctx.fillStyle = color;
  ctx.fill();
}

function goal(ctx: CanvasRenderingContext2D, side: Side) {
  const left = side === 'blue';
  const x = left ? -25 : PITCH.width;
  const goalHeight = PITCH.goalBottom - PITCH.goalTop;

  ctx.fillStyle = left ? '#263e52' : '#533c37';
  ctx.fillRect(x, PITCH.goalTop, 25, goalHeight);
  ctx.strokeStyle = '#a7b4ad';
  ctx.lineWidth = 2;
  ctx.strokeRect(x, PITCH.goalTop, 25, goalHeight);

  ctx.beginPath();
  for (let y = PITCH.goalTop + 12; y < PITCH.goalBottom; y += 12) {
    ctx.moveTo(x, y);
    ctx.lineTo(x + 25, y);
  }
  ctx.moveTo(x + 12.5, PITCH.goalTop);
  ctx.lineTo(x + 12.5, PITCH.goalBottom);
  ctx.strokeStyle = '#a7b4ad50';
  ctx.lineWidth = 1;
  ctx.stroke();
}

function field(ctx: CanvasRenderingContext2D) {
  const { width, height, goalTop, goalBottom, postRadius } = PITCH;
  for (let stripe = 0; stripe < 10; stripe += 1) {
    ctx.fillStyle = stripe % 2 === 0 ? '#2c573f' : '#315e45';
    ctx.fillRect(stripe * width / 10, 0, width / 10, height);
  }

  goal(ctx, 'blue');
  goal(ctx, 'red');
  ctx.strokeStyle = '#9dbca4';
  ctx.lineWidth = 2;
  ctx.strokeRect(0, 0, width, height);
  ctx.strokeRect(0, height / 2 - 143, 132, 286);
  ctx.strokeRect(width - 132, height / 2 - 143, 132, 286);
  ctx.strokeRect(0, height / 2 - 72, 48, 144);
  ctx.strokeRect(width - 48, height / 2 - 72, 48, 144);
  ctx.beginPath();
  ctx.moveTo(width / 2, 0);
  ctx.lineTo(width / 2, height);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(width / 2, height / 2, 72, 0, 2 * Math.PI);
  ctx.stroke();
  circle(ctx, width / 2, height / 2, 4, '#9dbca4');

  for (const x of [0, width]) {
    for (const y of [goalTop, goalBottom]) circle(ctx, x, y, postRadius, '#e3edde');
  }
}

function footballer(ctx: CanvasRenderingContext2D, state: MatchState, side: Side, index: number) {
  const { x, y } = state.players[side][index];
  const control = state.controls[side];
  const active = control.index === index;
  const label = state.teamSize === 3 ? index + 1 : side === 'blue' ? 1 : 2;
  circle(ctx, x + 2, y + 5, PLAYER.radius + 2, '#0d1c15a0');
  if (active && state.teamSize === 3) {
    ctx.beginPath();
    ctx.arc(x, y, PLAYER.radius + 7, 0, 2 * Math.PI);
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#cbf27f';
    ctx.stroke();
  }
  circle(ctx, x, y, PLAYER.radius + 2, '#edf5ed');
  circle(ctx, x, y, PLAYER.radius, PLAYER_COLOR[side]);
  ctx.fillStyle = '#152820';
  ctx.font = 'bold 17px system-ui';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(label), x, y + 1);
  if (active && control.chargeTicks) {
    const power = control.chargeTicks / KICK.chargeTicks;
    ctx.fillStyle = '#101914';
    ctx.fillRect(x - 20, y + 29, 40, 7);
    ctx.fillStyle = '#cbf27f';
    ctx.fillRect(x - 19, y + 30, 38 * power, 5);
  }
}

export function renderPitch(ctx: CanvasRenderingContext2D, state: MatchState) {
  const { width, height } = ctx.canvas;
  const scale = Math.min(width / BOARD.width, height / BOARD.height);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#17271e';
  ctx.fillRect(0, 0, width, height);
  ctx.setTransform(scale, 0, 0, scale,
    (width - BOARD.width * scale) / 2 + PITCH_MARGIN * scale,
    (height - BOARD.height * scale) / 2 + PITCH_MARGIN * scale);

  field(ctx);
  state.players.blue.forEach((_, index) => footballer(ctx, state, 'blue', index));
  state.players.red.forEach((_, index) => footballer(ctx, state, 'red', index));
  circle(ctx, state.ball.x + 2, state.ball.y + 4, BALL.radius + 1, '#10201695');
  circle(ctx, state.ball.x, state.ball.y, BALL.radius, '#f1f3df');
  circle(ctx, state.ball.x, state.ball.y, BALL.radius * 0.36, '#35463a');
}
