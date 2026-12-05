import { useEffect, useRef, useState, type FormEvent } from 'react';
import { PeerStats, PeerStatus } from './connection-status';
import { initialInvite, invitationLink, pastedInvite } from './rooms';
import { useLobby } from './use-lobby';
import { readSavedRoom } from './room-recovery';
import { OnlineRoom } from './multiplayer/online-room';

type Controller = ReturnType<typeof useLobby>;
type Lobby = NonNullable<Controller['lobby']>;

function Pitch() {
  return (
    <div className="pitch-frame" aria-hidden="true">
      <div className="pitch">
        <div className="halfway" /><div className="center-circle" />
        <div className="goal goal-left" /><div className="goal goal-right" />
        <div className="player player-host" /><div className="player player-host wide-top" /><div className="player player-host wide-bottom" />
        <div className="player player-guest" /><div className="player player-guest wide-top" /><div className="player player-guest wide-bottom" />
        <div className="ball" />
      </div>
    </div>
  );
}

function RoomPanel({ controller, lobby, origin }: { controller: Controller; lobby: Lobby; origin: string }) {
  const { session, room, connection, invitation, path, ping, received } = lobby;
  const [text, setText] = useState('');
  const [expiredInvite, setExpiredInvite] = useState<typeof invitation>();
  const inviteField = useRef<HTMLInputElement>(null);
  const { busy } = controller;
  const connected = connection === 'connected';
  const ready = session.seat === 'owner' ? room.ownerReady : room.guestReady;
  const invite = invitation ? invitationLink(origin, invitation.code) : '';
  const expired = Boolean(invitation && expiredInvite === invitation && !room.guestPresent);
  const next = !room.guestPresent ? 'Share the invite link with your opponent.'
    : !connected ? 'Mark ready becomes available once you are connected.'
      : room.allReady ? 'Both players ready. Starting the match…'
        : ready ? 'Waiting for the other player to mark ready.' : 'The match starts when both players are ready.';

  useEffect(() => {
    if (!invitation || room.guestPresent) return;
    const timeout = window.setTimeout(() => setExpiredInvite(invitation), Math.max(0, invitation.expiresAtMs - Date.now()));
    return () => window.clearTimeout(timeout);
  }, [invitation, room.guestPresent]);

  async function copyInvite() {
    try {
      await navigator.clipboard.writeText(invite);
      controller.setError('');
      controller.setNotice('Invite link copied.');
    } catch {
      inviteField.current?.focus();
      inviteField.current?.select();
      controller.setError('Select the invite field and copy the link manually.');
    }
  }

  function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = text.trim();
    if (value) controller.send(session, value, () => setText(''));
  }

  return (
    <>
      <div className="panel-heading">
        <h2 id="room-heading">Room lobby</h2>
        <PeerStatus state={connection} waitingForGuest={!room.guestPresent} label="Peer connection" />
      </div>
      <dl className="seats" aria-label="Room seats">
        <div data-ready={room.ownerReady}><dt><span className="seat-dot host" />Host{session.seat === 'owner' ? ' (you)' : ''}</dt><dd>Blue team · {room.ownerReady ? 'Ready' : 'Not ready'}</dd></div>
        <div data-ready={room.guestReady}><dt><span className="seat-dot guest" />Guest{session.seat === 'guest' ? ' (you)' : ''}</dt><dd>Red team · {!room.guestPresent ? 'Open seat' : room.guestReady ? 'Ready' : 'Not ready'}</dd></div>
      </dl>
      {invitation && (
        <div className="invite-block">
          <label htmlFor="share-invite">Invite link</label>
          <div className="field-row">
            <input ref={inviteField} id="share-invite" value={invite} readOnly onFocus={(event) => event.currentTarget.select()} />
            <button type="button" className="secondary" disabled={expired} onClick={() => { void copyInvite(); }}>Copy link</button>
          </div>
          {expired && <p className="field-help" role="status">This link expired. Generate a new one to invite your friend.</p>}
          {!room.guestPresent && <button type="button" className="text-button" disabled={busy} onClick={() => { void controller.renew(session); }}>Generate new link</button>}
        </div>
      )}
      <div className="room-actions">
        <button type="button" disabled={busy || !connected} onClick={() => { void controller.toggleReady(session); }}>{ready ? 'Mark unready' : 'Mark ready'}</button>
        {room.guestPresent && (connection === 'failed' || connection === 'disconnected') && (
          <button type="button" className="secondary" disabled={busy} onClick={() => { void controller.reconnect(session); }}>Reconnect</button>
        )}
        <button type="button" className="secondary" disabled={busy} onClick={() => { void controller.leave(session); }}>Leave room</button>
      </div>
      <p className="ready-note" role="status" aria-label="Lobby next step">{next}</p>
      <section className="connection-test" aria-labelledby="test-heading">
        <h3 id="test-heading">Connection test</h3>
        <div className="connection-details">
          <PeerStats path={path} ping={ping} />
          <button type="button" className="text-button" disabled={busy || !connected} onClick={() => { void controller.ping(session); }}>Measure ping</button>
        </div>
        <details className="test-messages" open={received.length ? true : undefined}>
          <summary>Test messages</summary>
          <form onSubmit={send}>
            <label htmlFor="test-message">Test message</label>
            <div className="field-row">
              <input id="test-message" maxLength={120} value={text} onChange={(event) => setText(event.currentTarget.value)} disabled={!connected} />
              <button type="submit" className="secondary" disabled={busy || !connected || !text.trim()}>Send</button>
            </div>
          </form>
          <ul className="messages" role="log" aria-label="Received messages">
            {received.map((message, index) => <li key={index}>{message}</li>)}
          </ul>
        </details>
      </section>
    </>
  );
}

export function App({ origin, initialCode = '' }: { origin: string; initialCode?: string }) {
  const controller = useLobby(origin, Boolean(initialCode));
  const { lobby, busy, signedIn, notice, error, setNotice, setError } = controller;
  const [mode, setMode] = useState<'host' | 'guest'>(() => initialCode || readSavedRoom()?.seat === 'guest' ? 'guest' : 'host');
  const [code, setCode] = useState(initialCode);
  const joinButton = useRef<HTMLButtonElement>(null);
  const inRoom = Boolean(lobby);

  useEffect(() => {
    let focusFrame = 0;
    function followInvite() {
      const invite = initialInvite(new URL(window.location.href));
      if (!invite.code) return;
      if (invite.cleanUrl) window.history.replaceState(null, '', invite.cleanUrl);
      if (inRoom) return;
      setError('');
      setNotice('');
      setMode('guest');
      setCode(invite.code);
      cancelAnimationFrame(focusFrame);
      focusFrame = requestAnimationFrame(() => joinButton.current?.focus());
    }
    window.addEventListener('hashchange', followInvite);
    return () => {
      cancelAnimationFrame(focusFrame);
      window.removeEventListener('hashchange', followInvite);
    };
  }, [inRoom, setError, setNotice]);

  function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const passphrase = new FormData(form).get('passphrase');
    form.reset();
    if (typeof passphrase === 'string' && passphrase) void controller.login(passphrase);
  }

  function join(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const invite = pastedInvite(code, origin);
    if (!invite) {
      controller.setNotice('');
      controller.setError('Enter a room invitation from this site.');
      return;
    }
    void controller.join(invite, () => setCode(''));
  }

  function switchMode(next: typeof mode) {
    controller.setError('');
    controller.setNotice('');
    setMode(next);
  }

  const layout = (
    <main className="layout">
      <header className="identity">
        <h1>Backyard<br />Football<span>.</span></h1>
        <p>Private 3-a-side matches</p>
        <Pitch />
      </header>
      <section className="panel" aria-labelledby="room-heading">
        {lobby ? <RoomPanel controller={controller} lobby={lobby} origin={origin} /> : (
          <>
            <h2 id="room-heading">{mode === 'host' ? 'Host a room' : 'Join a room'}</h2>
            <div className="mode" aria-label="Room role" role="group">
              <button type="button" aria-pressed={mode === 'host'} disabled={busy} onClick={() => switchMode('host')}>Host</button>
              <button type="button" aria-pressed={mode === 'guest'} disabled={busy} onClick={() => switchMode('guest')}>Join</button>
            </div>
            {mode === 'guest' ? (
              <form className="entry-form" onSubmit={join}>
                <label htmlFor="invite">Invitation</label>
                <input id="invite" value={code} maxLength={512} onChange={(event) => setCode(event.currentTarget.value)} autoCapitalize="none" autoComplete="off" spellCheck={false} aria-describedby="invite-help" autoFocus={!code} required />
                <p id="invite-help" className="field-help">Use the latest invite link or code from your host.</p>
                <button ref={joinButton} type="submit" disabled={busy} autoFocus={Boolean(code)}>{busy ? 'Joining room…' : 'Join room'}</button>
              </form>
            ) : signedIn ? (
              <div className="room-actions">
                <button type="button" disabled={busy} onClick={() => { void controller.create(); }}>Create room</button>
                <button type="button" className="secondary" disabled={busy} onClick={() => { void controller.logout(); }}>Sign out</button>
              </div>
            ) : (
              <form className="entry-form" onSubmit={login}>
                <label htmlFor="passphrase">Owner passphrase</label>
                <input id="passphrase" name="passphrase" type="password" autoComplete="current-password" required />
                <button type="submit" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
              </form>
            )}
          </>
        )}
        {error && <p className="notice error" role="alert">{error}</p>}
        {notice && <p className="notice" role="status">{notice}</p>}
        {!lobby && controller.canRecover && <button type="button" className="text-button" disabled={busy} onClick={controller.recoverRoom}>Retry room recovery</button>}
      </section>
    </main>
  );
  if (!lobby) return layout;
  return (
    <OnlineRoom
      key={lobby.room.roomId} session={lobby.session} room={lobby.room} connection={lobby.connection}
      path={lobby.path} ping={lobby.ping} busy={busy} error={error}
      onReady={() => { void controller.toggleReady(lobby.session); }}
      onReconnect={() => { void controller.reconnect(lobby.session); }}
      onLeave={() => { void controller.leave(lobby.session); }}
    >{layout}</OnlineRoom>
  );
}
