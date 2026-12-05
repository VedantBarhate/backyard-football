import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import type { RoomSession } from 'backyard-connect/rooms';
import { PeerStats, PeerStatus, type PeerPath } from '../connection-status';
import { createKeyboard } from '../game/keyboard';
import { MatchScreen, phaseText, readHud, sameHud } from '../game/match-screen';
import { OnlineMatch } from './match';

interface OnlineRoomProps {
  session: RoomSession;
  room: RoomSession['room'];
  connection: RoomSession['state'];
  path: PeerPath;
  ping?: number;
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

export function OnlineRoom({ session, room, connection, path, ping, children, busy, error, onReady, onReconnect, onLeave }: OnlineRoomProps) {
  const [keyboard] = useState(() => createKeyboard('blue'));
  const [screen, setScreen] = useState<Screen>({ hud: null, waiting: true, notice: '' });
  const game = useRef<OnlineMatch | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const overlayButton = useRef<HTMLButtonElement>(null);
  const side = session.seat === 'owner' ? 'blue' : 'red';
  const ready = side === 'blue' ? room.ownerReady : room.guestReady;
  const read = useCallback((now: number) => game.current?.presentation(now) ?? null, []);
  const clear = useCallback(() => game.current?.releaseControls(), []);

  useEffect(() => {
    const online = new OnlineMatch(session, keyboard.clear);
    game.current = online;
    online.setVisible(!document.hidden);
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
    const onVisibility = () => online.setVisible(!document.hidden);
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

  useEffect(() => {
    if (screen.waiting && !busy) overlayButton.current?.focus();
  }, [busy, connection, ready, screen.waiting]);

  if (!screen.hud) {
    return <>{screen.notice && <p className="room-match-alert" role="alert">{screen.notice}</p>}{children}</>;
  }

  function onKeyDown(event: KeyboardEvent<HTMLCanvasElement>) {
    if (!keyboard.handles(event.code)) return;
    event.preventDefault();
    if (game.current?.canControl()) keyboard.press(event.code, event.repeat);
  }

  const waiting = screen.waiting;
  const hiddenPause = screen.hud.paused && !waiting;
  const waitTitle = connection !== 'connected' ? 'Connection interrupted'
    : !room.allReady ? 'Waiting to resume' : 'Synchronizing match';
  return (
    <MatchScreen
      hud={screen.hud} read={read} canvas={canvas} side={side}
      headerAction={<div className="match-actions">
        <div className="match-connection" aria-label="Connection diagnostics">
          <PeerStatus state={connection} label="Match connection" />
          {connection === 'connected' && <span className="match-path"><PeerStats path={path} ping={ping} /></span>}
        </div>
        <button type="button" className="secondary" disabled={busy} onClick={onLeave}>Leave room</button>
      </div>}
      overlayTitle={waiting ? waitTitle : hiddenPause ? 'Host tab paused' : phaseText(screen.hud)}
      overlayActions={waiting ? <>
        <p className="overlay-detail">{connection !== 'connected' ? 'The match clock is paused while the connection recovers.'
          : !room.allReady ? ready ? 'Waiting for the other player to mark ready.' : 'Mark ready to continue from the current score.'
            : 'Waiting for both players to receive the match state.'}</p>
        {connection === 'connected' && !room.allReady && !ready && <button ref={overlayButton} type="button" disabled={busy} onClick={onReady}>Mark ready</button>}
        {(connection === 'failed' || connection === 'disconnected') && <button ref={overlayButton} type="button" disabled={busy} onClick={onReconnect}>Reconnect</button>}
        {error && <p className="error" role="alert">{error}</p>}
      </> : hiddenPause ? <p className="overlay-detail">Play resumes when the host returns to the game tab.</p> : screen.hud.phase === 'full-time' ? (
        <p className="rematch-countdown">Next match in <output role="timer" aria-label="Next match countdown">{Math.max(1, screen.hud.countdown)}s</output></p>
      ) : undefined}
      onKeyDown={onKeyDown} onKeyUp={keyboard.release} onBlur={clear}
    />
  );
}
