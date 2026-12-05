import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { clearShots, createMatch, setPaused, stepMatch, type MatchState } from './engine';
import { createKeyboard } from './keyboard';
import { MatchScreen, phaseText, readHud, sameHud } from './match-screen';
import { TICK_SECONDS } from './rules';

export function LocalMatch() {
  const [runtime] = useState(() => ({ match: createMatch(), keyboard: createKeyboard(), started: false, resetClock: false }));
  const [started, setStarted] = useState(false);
  const [hud, setHud] = useState(() => readHud(runtime.match));
  const canvas = useRef<HTMLCanvasElement>(null);
  const read = useCallback(() => runtime.match, [runtime]);
  const publish = useCallback(() => {
    const next = readHud(runtime.match);
    setHud((previous) => sameHud(next, previous) ? previous : next);
  }, [runtime]);

  useEffect(() => {
    let frameId = 0;
    let lastFrame: number | undefined;
    let pendingSeconds = 0;
    function frame(timestamp: number) {
      const { match, keyboard } = runtime;
      if (runtime.resetClock) {
        runtime.resetClock = false;
        lastFrame = timestamp;
        pendingSeconds = 0;
      }
      const elapsed = Math.min(0.1, (timestamp - (lastFrame ?? timestamp)) / 1000);
      lastFrame = timestamp;
      if (runtime.started && !match.paused && match.phase !== 'full-time') {
        pendingSeconds += elapsed;
        let stepped = false;
        while (pendingSeconds >= TICK_SECONDS) {
          const phase: MatchState['phase'] = match.phase;
          stepMatch(match, keyboard.sample());
          if (phase !== match.phase) keyboard.clear();
          pendingSeconds -= TICK_SECONDS;
          stepped = true;
        }
        if (stepped) publish();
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

    frameId = requestAnimationFrame(frame);
    window.addEventListener('blur', pauseOnBlur);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelAnimationFrame(frameId);
      runtime.keyboard.clear();
      window.removeEventListener('blur', pauseOnBlur);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [publish, runtime]);

  function startMatch() {
    runtime.match = createMatch();
    runtime.started = true;
    runtime.resetClock = true;
    runtime.keyboard.clear();
    setStarted(true);
    publish();
    canvas.current?.focus();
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
    if (runtime.match.phase === 'playing' && !runtime.match.paused) runtime.keyboard.press(event.code, event.repeat);
  }

  return (
    <MatchScreen
      hud={hud} read={read} canvas={canvas}
      headerAction={<button className="secondary" type="button" disabled={!started || hud.paused || hud.phase === 'full-time'} onClick={togglePause}>Pause</button>}
      overlayTitle={!started ? 'Local 3-a-side' : hud.paused ? 'Match paused' : phaseText(hud)}
      overlayActions={!started || hud.phase === 'full-time' ? (
        <button type="button" onClick={startMatch}>{started ? 'Play again' : 'Kick off'}</button>
      ) : hud.paused ? (
        <>
          <button type="button" onClick={togglePause}>Resume match</button>
          <button type="button" className="secondary" onClick={startMatch}>Restart match</button>
        </>
      ) : undefined}
      onKeyDown={onKeyDown} onKeyUp={runtime.keyboard.release}
      onBlur={() => { runtime.keyboard.clear(); clearShots(runtime.match); }}
    />
  );
}
