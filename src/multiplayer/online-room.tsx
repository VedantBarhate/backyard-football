import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import type { RoomSession } from 'backyard-connect/rooms';
import { createKeyboard } from '../game/keyboard';
import { MatchScreen, phaseText, readHud, sameHud } from '../game/match-screen';
import { OnlineMatch } from './match';

interface OnlineRoomProps {
  session: RoomSession;
  room: RoomSession['room'];
  connection: RoomSession['state'];
  children: ReactNode;
  busy: boolean;
  error: string;
  onReady: () => void;
  onReconnect: () => void;
  onLeave: () => void;
}

interface Screen {
  hud: ReturnType<typeof readHud> | null;
  waiting: boolean;
  notice: string;
}

export function OnlineRoom({ session, room, connection, children, busy, error, onReady, onReconnect, onLeave }: OnlineRoomProps) {
  const [keyboard] = useState(() => createKeyboard('blue'));
  const [screen, setScreen] = useState<Screen>({ hud: null, waiting: true, notice: '' });
  const game = useRef<OnlineMatch | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const side = session.seat === 'owner' ? 'blue' : 'red';
  const read = useCallback((now: number) => game.current?.presentation(now) ?? null, []);
  const clear = useCallback(() => game.current?.clearPrediction(), []);

  useEffect(() => {
    const online = new OnlineMatch(session, keyboard.clear);
    game.current = online;
    const sample = () => keyboard.sample().blue;
    let frameId = 0;
    const onFrame = (timestamp: number) => {
      online.frame(timestamp, sample);
      const { match, waiting, notice } = online.view();
      const hud = match ? readHud(match) : null;
      setScreen((previous) => previous.waiting === waiting && previous.notice === notice
        && (hud && previous.hud ? sameHud(hud, previous.hud) : hud === previous.hud) ? previous : { hud, waiting, notice });
      frameId = requestAnimationFrame(onFrame);
    };
    frameId = requestAnimationFrame(onFrame);
    window.addEventListener('blur', clear);
    const onVisibility = () => { if (document.hidden) clear(); };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelAnimationFrame(frameId);
      window.removeEventListener('blur', clear);
      document.removeEventListener('visibilitychange', onVisibility);
      online.dispose();
      game.current = null;
    };
  }, [clear, keyboard, session]);

  const onPitch = Boolean(screen.hud);
  useEffect(() => {
    if (onPitch && !screen.waiting) canvas.current?.focus();
  }, [onPitch, screen.waiting]);

  if (!screen.hud) {
    return <>{screen.notice && <p className="room-match-alert" role="alert">{screen.notice}</p>}{children}</>;
  }

  function onKeyDown(event: KeyboardEvent<HTMLCanvasElement>) {
    if (!keyboard.handles(event.code)) return;
    event.preventDefault();
    if (game.current?.canControl()) keyboard.press(event.code, event.repeat);
  }

  const ready = side === 'blue' ? room.ownerReady : room.guestReady;
  const waiting = screen.waiting;
  const waitTitle = connection !== 'connected' ? 'Connection interrupted'
    : !room.allReady ? 'Waiting to resume' : 'Synchronizing match';
  return (
    <MatchScreen
      hud={screen.hud} read={read} canvas={canvas} side={side}
      headerAction={<button type="button" className="secondary" disabled={busy} onClick={onLeave}>Leave room</button>}
      overlayTitle={waiting ? waitTitle : phaseText(screen.hud)}
      overlayActions={waiting ? <>
        {connection === 'connected' && !room.allReady && <button type="button" disabled={busy || ready} onClick={onReady}>{ready ? 'Ready' : 'Mark ready'}</button>}
        {(connection === 'failed' || connection === 'disconnected') && <button type="button" disabled={busy} onClick={onReconnect}>Reconnect</button>}
        {error && <p className="error" role="alert">{error}</p>}
      </> : screen.hud.phase === 'full-time' ? (
        <p>Next match in <output role="timer" aria-label="Next match countdown">{Math.max(1, screen.hud.countdown)}s</output></p>
      ) : undefined}
      onKeyDown={onKeyDown} onKeyUp={keyboard.release} onBlur={clear}
    />
  );
}
