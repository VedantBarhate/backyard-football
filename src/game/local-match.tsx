import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { clearShots, createMatch, setPaused, stepMatch, winner, type MatchState, type TeamSize } from './engine';
import { createKeyboard } from './keyboard';
import { BOARD, renderPitch } from './pitch';
import { TICK_RATE, TICK_SECONDS } from './rules';
import './local-match.css';

function readHud(match: MatchState, started: boolean) {
  return {
    blue: match.score.blue, red: match.score.red, seconds: Math.ceil(match.clockTicks / TICK_RATE),
    phase: match.phase, countdown: Math.ceil(match.phaseTicks / TICK_RATE), paused: match.paused,
    lastGoal: match.lastGoal, winner: winner(match), started,
    teamSize: match.teamSize, blueActive: match.controls.blue.index + 1, redActive: match.controls.red.index + 1,
  };
}

function clock(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

function overlay(hud: ReturnType<typeof readHud>) {
  if (!hud.started) return { title: 'Local match', action: 'Kick off' };
  if (hud.paused) return { title: 'Match paused', action: 'Resume match' };
  if (hud.phase === 'full-time') {
    const title = hud.winner === 'draw' ? 'Draw' : hud.winner === 'blue' ? 'Blue wins' : 'Red wins';
    return { title, action: 'Play again' };
  }
  if (hud.phase === 'goal') return { title: hud.lastGoal === 'blue' ? 'Blue scores' : 'Red scores' };
  if (hud.phase === 'countdown') return { title: String(hud.countdown) };
  return null;
}

const MAX_FRAME_SECONDS = 0.1;

export function LocalMatch() {
  const [runtime] = useState(() => ({ match: createMatch(), keyboard: createKeyboard(), started: false, resetClock: false }));
  const [hud, setHud] = useState(() => readHud(runtime.match, false));
  const previousHud = useRef(hud);
  const canvas = useRef<HTMLCanvasElement>(null);
  const publish = useCallback(() => {
    const next = readHud(runtime.match, runtime.started);
    if (Object.keys(next).some((key) => next[key as keyof typeof next] !== previousHud.current[key as keyof typeof next])) {
      previousHud.current = next;
      setHud(next);
    }
  }, [runtime]);

  useEffect(() => {
    const surface = canvas.current;
    const ctx = surface?.getContext('2d');
    if (!surface || !ctx) return;
    let frameId = 0;
    let lastFrame: number | undefined;
    let pendingSeconds = 0;
    let drawnMatch: MatchState | undefined;

    function sizeCanvas() {
      if (!surface || !ctx) return;
      const rect = surface.getBoundingClientRect();
      const scale = Math.min(window.devicePixelRatio || 1, 2);
      surface.width = Math.max(1, Math.round(rect.width * scale));
      surface.height = Math.max(1, Math.round(rect.height * scale));
      renderPitch(ctx, runtime.match);
    }

    function frame(timestamp: number) {
      if (!ctx) return;
      const { match, keyboard } = runtime;
      if (runtime.resetClock) {
        runtime.resetClock = false;
        lastFrame = timestamp;
        pendingSeconds = 0;
      }
      const elapsed = Math.min((timestamp - (lastFrame ?? timestamp)) / 1000, MAX_FRAME_SECONDS);
      lastFrame = timestamp;
      let stepped = false;

      if (runtime.started && !match.paused && match.phase !== 'full-time') {
        pendingSeconds += elapsed;
        while (pendingSeconds >= TICK_SECONDS && !winner(match)) {
          const phase: MatchState['phase'] = match.phase;
          stepMatch(match, keyboard.sample());
          if (phase !== match.phase) keyboard.clear();
          pendingSeconds -= TICK_SECONDS;
          stepped = true;
        }
      }

      if (stepped || drawnMatch !== match) {
        renderPitch(ctx, match);
        drawnMatch = match;
        publish();
      }
      frameId = requestAnimationFrame(frame);
    }

    function pauseOnBlur() {
      runtime.keyboard.clear();
      if (!runtime.started || runtime.match.phase === 'full-time') return;
      setPaused(runtime.match, true);
      runtime.resetClock = true;
      publish();
    }

    function onVisibility() {
      if (document.hidden) pauseOnBlur();
    }

    const observer = new ResizeObserver(sizeCanvas);
    observer.observe(surface);
    sizeCanvas();
    frameId = requestAnimationFrame(frame);
    window.addEventListener('blur', pauseOnBlur);
    window.addEventListener('resize', sizeCanvas);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frameId);
      runtime.keyboard.clear();
      window.removeEventListener('blur', pauseOnBlur);
      window.removeEventListener('resize', sizeCanvas);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [publish, runtime]);

  function startMatch() {
    runtime.match = createMatch(runtime.match.teamSize);
    runtime.started = true;
    runtime.resetClock = true;
    runtime.keyboard.clear();
    publish();
    canvas.current?.focus();
  }

  function chooseTeamSize(size: TeamSize) {
    runtime.match = createMatch(size);
    publish();
  }

  function chooseFormat() {
    runtime.started = false;
    runtime.keyboard.clear();
    chooseTeamSize(runtime.match.teamSize);
  }

  function togglePause() {
    if (!runtime.started || runtime.match.phase === 'full-time') return;
    setPaused(runtime.match, !runtime.match.paused);
    runtime.resetClock = true;
    runtime.keyboard.clear();
    publish();
    if (!runtime.match.paused) canvas.current?.focus();
  }

  function onKeyDown(event: KeyboardEvent<HTMLCanvasElement>) {
    if (event.code === 'Escape') {
      if (!event.repeat) togglePause();
      return;
    }
    if (!runtime.keyboard.handles(event.code)) return;
    event.preventDefault();
    if (runtime.match.phase === 'playing' && !runtime.match.paused) {
      runtime.keyboard.press(event.code, event.repeat);
    }
  }

  const message = overlay(hud);

  return (
    <main className="local-game">
      <header className="game-header">
        <h1>Backyard Football<span>.</span></h1>
        <button className="secondary" type="button" disabled={!hud.started || hud.paused || hud.phase === 'full-time'} onClick={togglePause}>Pause</button>
      </header>
      <section className="game-score" aria-label="Scoreboard">
        <div className="game-team game-blue">{hud.teamSize === 3 && <output className="game-team-number" aria-label="Blue active player">{hud.blueActive}</output>}<span>Blue</span><output aria-label="Blue score">{hud.blue}</output></div>
        <div className="game-match-time"><time aria-label="Match time">{clock(hud.seconds)}</time>{hud.phase === 'full-time' && <span>Full time</span>}</div>
        <div className="game-team game-red"><output aria-label="Red score">{hud.red}</output><span>Red</span>{hud.teamSize === 3 && <output className="game-team-number" aria-label="Red active player">{hud.redActive}</output>}</div>
      </section>
      <div className="game-board">
        <canvas
          ref={canvas} width={BOARD.width} height={BOARD.height} tabIndex={0}
          aria-label="Football pitch" aria-describedby="local-controls"
          onKeyDown={onKeyDown} onKeyUp={(event) => runtime.keyboard.release(event.code)}
          onBlur={() => { runtime.keyboard.clear(); clearShots(runtime.match); }}
        >Two-player football pitch. A browser with Canvas support is required.</canvas>
        {message && (
          <div className={`game-overlay${message.action ? ' game-overlay-action' : ''}`}>
            <div className="game-overlay-content">
              <h2 role="status">{message.title}</h2>
              {!hud.started && (
                <fieldset className="game-format">
                  <legend>Team size</legend>
                  {([1, 3] as const).map((size) => (
                    <label key={size}>
                      <input type="radio" name="team-size" checked={hud.teamSize === size} onChange={() => chooseTeamSize(size)} />
                      {size}-a-side
                    </label>
                  ))}
                </fieldset>
              )}
              {message.action && <button type="button" onClick={hud.paused ? togglePause : startMatch}>{message.action}</button>}
              {hud.paused && <button type="button" className="secondary" onClick={startMatch}>Restart match</button>}
              {(hud.paused || hud.phase === 'full-time') && <button type="button" className="secondary" onClick={chooseFormat}>Change format</button>}
            </div>
          </div>
        )}
      </div>
      <div className="game-controls" id="local-controls">
        <div>
          <strong className="game-blue">Blue</strong>
          <span><kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd> move · <kbd>Space</kbd> shoot{hud.teamSize === 3 && <> · <kbd>Q</kbd> switch</>}</span>
        </div>
        <div>
          <strong className="game-red">Red</strong>
          <span><kbd>↑</kbd> <kbd>←</kbd> <kbd>↓</kbd> <kbd>→</kbd> move · <kbd>Enter</kbd> shoot{hud.teamSize === 3 && <> · <kbd>Right Shift</kbd> switch</>}</span>
        </div>
        <span>Hold shoot to charge</span>
        <span><kbd>Esc</kbd> pause</span>
      </div>
    </main>
  );
}
