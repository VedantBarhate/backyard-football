import { useEffect, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import { winner, type MatchState, type Side } from './engine';
import { BOARD, renderPitch } from './pitch';
import { TICK_RATE } from './rules';
import './local-match.css';

export function readHud(match: MatchState) {
  return {
    blue: match.score.blue, red: match.score.red, seconds: Math.ceil(match.clockTicks / TICK_RATE),
    phase: match.phase, countdown: Math.ceil(match.phaseTicks / TICK_RATE), paused: match.paused,
    lastGoal: match.lastGoal, winner: winner(match), blueActive: match.controls.blue.index + 1, redActive: match.controls.red.index + 1,
  };
}

type Hud = ReturnType<typeof readHud>;

export function sameHud(a: Hud, b: Hud) {
  return (Object.keys(a) as (keyof Hud)[]).every((key) => a[key] === b[key]);
}

export function phaseText(hud: Hud): string | null {
  if (hud.phase === 'full-time') return hud.winner === 'draw' ? 'Draw' : hud.winner === 'blue' ? 'Blue wins' : 'Red wins';
  if (hud.phase === 'goal') return hud.lastGoal === 'blue' ? 'Blue scores' : 'Red scores';
  if (hud.phase === 'countdown') return `Kickoff in ${hud.countdown}`;
  return null;
}

interface MatchScreenProps {
  hud: Hud;
  side?: Side;
  headerAction: ReactNode;
  overlayTitle: string | null;
  overlayActions?: ReactNode;
  canvas: RefObject<HTMLCanvasElement | null>;
  read: (now: number) => MatchState | null;
  onKeyDown: (event: KeyboardEvent<HTMLCanvasElement>) => void;
  onKeyUp: (code: string) => void;
  onBlur: () => void;
}

function Controls({ side }: { side?: Side }) {
  return (
    <div className="game-controls" id="football-controls">
      <div><strong className={side === 'red' ? 'game-red' : 'game-blue'}>{side === 'red' ? 'Red' : 'Blue'}</strong><span><kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd> move · <kbd>Space</kbd> shoot · <kbd>Q</kbd> switch</span></div>
      {!side && <div><strong className="game-red">Red</strong><span><kbd>↑</kbd> <kbd>←</kbd> <kbd>↓</kbd> <kbd>→</kbd> move · <kbd>Enter</kbd> shoot · <kbd>Right Shift</kbd> switch</span></div>}
      <span>Hold shoot to charge</span>
      {!side && <span><kbd>Esc</kbd> pause</span>}
    </div>
  );
}

export function MatchScreen({ hud, side, headerAction, overlayTitle, overlayActions, canvas, read, onKeyDown, onKeyUp, onBlur }: MatchScreenProps) {
  useEffect(() => {
    const surface = canvas.current;
    const ctx = surface?.getContext('2d');
    if (!surface || !ctx) return;
    let frameId = 0;
    let last: number[] = [];

    const frame = (now: number) => {
      const state = read(now);
      if (state) {
        const values = [state.ball.x, state.ball.y, state.controls.blue.index, state.controls.red.index,
          state.controls.blue.chargeTicks, state.controls.red.chargeTicks,
          ...state.players.blue.flatMap(({ x, y }) => [x, y]), ...state.players.red.flatMap(({ x, y }) => [x, y])];
        if (values.some((value, index) => value !== last[index])) {
          renderPitch(ctx, state);
          last = values;
        }
      }
      frameId = requestAnimationFrame(frame);
    };
    const resize = () => {
      const rect = surface.getBoundingClientRect();
      const scale = Math.min(window.devicePixelRatio || 1, 2);
      surface.width = Math.max(1, Math.round(rect.width * scale));
      surface.height = Math.max(1, Math.round(rect.height * scale));
      last = [];
    };
    const observer = new ResizeObserver(resize);
    observer.observe(surface);
    resize();
    frameId = requestAnimationFrame(frame);
    window.addEventListener('resize', resize);
    return () => {
      cancelAnimationFrame(frameId);
      observer.disconnect();
      window.removeEventListener('resize', resize);
    };
  }, [canvas, read]);

  const time = `${Math.floor(hud.seconds / 60)}:${String(hud.seconds % 60).padStart(2, '0')}`;
  return (
    <main className="local-game">
      <header className="game-header">
        <h1>Backyard Football<span>.</span></h1>
        {headerAction}
      </header>
      <section className="game-score" aria-label="Scoreboard">
        <div className="game-team game-blue"><output className="game-team-number" aria-label="Blue active player">{hud.blueActive}</output><span className="game-team-name">Blue{side === 'blue' && <small>You</small>}</span><output aria-label="Blue score">{hud.blue}</output></div>
        <div className="game-match-time"><time aria-label="Match time">{time}</time>{hud.phase === 'full-time' && <span>Full time</span>}</div>
        <div className="game-team game-red"><output aria-label="Red score">{hud.red}</output><span className="game-team-name">Red{side === 'red' && <small>You</small>}</span><output className="game-team-number" aria-label="Red active player">{hud.redActive}</output></div>
      </section>
      <div className="game-board">
        <canvas
          ref={canvas} width={BOARD.width} height={BOARD.height} tabIndex={0}
          aria-label="Football pitch" aria-describedby="football-controls"
          onKeyDown={onKeyDown} onKeyUp={(event) => onKeyUp(event.code)} onBlur={onBlur}
        >Two-player football pitch. A browser with Canvas support is required.</canvas>
        {overlayTitle && (
          <div className={`game-overlay${overlayActions ? ' game-overlay-action' : ''}`}>
            <div className="game-overlay-content">
              <h2 role="status">{overlayTitle}</h2>
              {overlayActions}
            </div>
          </div>
        )}
      </div>
      <Controls side={side} />
    </main>
  );
}
