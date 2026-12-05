import { useState, type FormEvent } from 'react';
import { invitationLink, pastedInvite } from './rooms';
import { useLobby } from './use-lobby';
import { OnlineRoom } from './multiplayer/online-room';

type Controller = ReturnType<typeof useLobby>;
type Lobby = NonNullable<Controller['lobby']>;

function Pitch() {
  return (
    <div className="pitch-frame" aria-hidden="true">
      <div className="pitch">
        <div className="halfway" /><div className="center-circle" />
        <div className="goal goal-left" /><div className="goal goal-right" />
        <div className="player player-host" /><div className="player player-guest" />
        <div className="ball" />
      </div>
    </div>
  );
}

function RoomPanel({ controller, lobby, origin }: { controller: Controller; lobby: Lobby; origin: string }) {
  const { session, room, connection, invitation, path, ping, received } = lobby;
  const [text, setText] = useState('');
  const { busy } = controller;
  const connected = connection === 'connected';
  const ready = session.seat === 'owner' ? room.ownerReady : room.guestReady;
  const invite = invitation ? invitationLink(origin, invitation.code) : '';
  const status = !room.guestPresent ? 'Waiting for a guest' : {
    connected: 'Connected', connecting: 'Connecting', failed: 'Connection failed',
    disconnected: 'Disconnected', closed: 'Room closed',
  }[connection];
  const connectionPath = path && [path.localCandidateType, path.remoteCandidateType].includes('relay')
    ? 'TURN relay' : path ? 'Direct WebRTC' : 'Unknown';

  async function copyInvite() {
    try {
      await navigator.clipboard.writeText(invite);
      controller.setError('');
      controller.setNotice('Invite link copied.');
    } catch {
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
        <span className="connection" data-connected={connected} role="status" aria-label="Peer connection">{status}</span>
      </div>
      <dl className="seats" aria-label="Room seats">
        <div><dt><span className="seat-dot host" />Host{session.seat === 'owner' ? ' (you)' : ''}</dt><dd>{room.ownerReady ? 'Ready' : 'Not ready'}</dd></div>
        <div><dt><span className="seat-dot guest" />Guest{session.seat === 'guest' ? ' (you)' : ''}</dt><dd>{!room.guestPresent ? 'Open seat' : room.guestReady ? 'Ready' : 'Not ready'}</dd></div>
      </dl>
      {invitation && (
        <div className="invite-block">
          <label htmlFor="share-invite">Invite link</label>
          <div className="field-row">
            <input id="share-invite" value={invite} readOnly onFocus={(event) => event.currentTarget.select()} />
            <button type="button" className="secondary" onClick={() => { void copyInvite(); }}>Copy link</button>
          </div>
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
      {room.allReady && connected && <p className="ready-note" role="status">Both players ready. Connecting match…</p>}
      <section className="connection-test" aria-labelledby="test-heading">
        <h3 id="test-heading">Connection test</h3>
        <div className="connection-details">
          <span>Path <output aria-label="Connection path" title={path ? `${path.localCandidateType} / ${path.remoteCandidateType}` : undefined}>{connectionPath}</output></span>
          <span>Ping <output aria-label="Round-trip time">{ping === undefined ? '—' : `${ping.toFixed(1)} ms`}</output></span>
          <button type="button" className="text-button" disabled={busy || !connected} onClick={() => { void controller.ping(session); }}>Measure ping</button>
        </div>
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
      </section>
    </>
  );
}

export function App({ origin, initialCode = '' }: { origin: string; initialCode?: string }) {
  const controller = useLobby(origin);
  const { lobby, busy, signedIn, notice, error } = controller;
  const [mode, setMode] = useState<'host' | 'guest'>(initialCode ? 'guest' : 'host');
  const [code, setCode] = useState(initialCode);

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
                <input id="invite" value={code} maxLength={512} onChange={(event) => setCode(event.currentTarget.value)} autoCapitalize="none" autoComplete="off" spellCheck={false} required />
                <button type="submit" disabled={busy}>Join room</button>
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
                <button type="submit" disabled={busy}>Sign in</button>
              </form>
            )}
          </>
        )}
        {error && <p className="notice error" role="alert">{error}</p>}
        {notice && <p className="notice" role="status">{notice}</p>}
      </section>
    </main>
  );
  if (!lobby) return layout;
  return (
    <OnlineRoom
      key={lobby.room.roomId} session={lobby.session} room={lobby.room} connection={lobby.connection}
      busy={busy} error={error}
      onReady={() => { void controller.toggleReady(lobby.session); }}
      onReconnect={() => { void controller.reconnect(lobby.session); }}
      onLeave={() => { void controller.leave(lobby.session); }}
    >{layout}</OnlineRoom>
  );
}
