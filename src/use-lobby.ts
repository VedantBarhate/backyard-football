import { useEffect, useRef, useState } from 'react';
import type { Invite, RoomSession, RoomView } from 'backyard-connect/rooms';
import type { PeerPath } from './connection-status';
import { createFootballRooms, describeRoomError, roomErrorMessage } from './rooms';

type Connection = RoomSession['state'];
const CONNECTION_REFRESH_MS = 5_000;

interface Lobby {
  session: RoomSession;
  room: RoomView;
  connection: Connection;
  invitation?: Invite;
  path?: PeerPath;
  ping?: number;
  received: string[];
}

export function useLobby(origin: string) {
  const [sdk] = useState(() => createFootballRooms(origin));
  const [lobby, setLobby] = useState<Lobby>();
  const [signedIn, setSignedIn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const subscription = useRef<{ session: RoomSession; dispose: () => void } | undefined>(undefined);
  const inFlight = useRef(false);

  useEffect(() => {
    const disconnect = () => subscription.current?.session.disconnect();
    window.addEventListener('pagehide', disconnect);
    return () => {
      window.removeEventListener('pagehide', disconnect);
      subscription.current?.dispose();
      subscription.current = undefined;
    };
  }, []);

  function update(session: RoomSession, changes: Partial<Omit<Lobby, 'session'>>) {
    setLobby((current) => current?.session === session ? { ...current, ...changes } : current);
  }

  function attach(session: RoomSession, invitation?: Invite) {
    subscription.current?.dispose();
    let generation = 0;
    let refresh: number | undefined;

    function watchConnection(current: number) {
      let sampling = false;
      async function sample() {
        if (sampling || session.state !== 'connected') return;
        sampling = true;
        const [path, ping] = await Promise.all([
          session.getIcePath().catch(() => undefined),
          session.ping(1800).catch(() => undefined),
        ]);
        sampling = false;
        if (current === generation && session.state === 'connected') update(session, { path, ping });
      }
      void sample();
      refresh = window.setInterval(() => { void sample(); }, CONNECTION_REFRESH_MS);
    }

    const onConnection = (connection: Connection) => {
      if (subscription.current?.session !== session) return;
      generation += 1;
      window.clearInterval(refresh);
      if (connection === 'closed') {
        subscription.current.dispose();
        subscription.current = undefined;
        setLobby(undefined);
        return;
      }
      update(session, { connection, path: undefined, ping: undefined });
      if (connection === 'connected') watchConnection(generation);
    };

    const unsubscribe = [
      session.onRoomChange((room) => update(session, { room })),
      session.onStateChange(onConnection),
      session.onError(({ message }) => setError(describeRoomError(message, 'The peer connection had a problem. Try reconnecting.'))),
      session.onMessage((message) => {
        if (message.kind !== 'text') return;
        setLobby((current) => current?.session === session
          ? { ...current, received: [...current.received.slice(-9), message.value.slice(0, 120)] }
          : current);
      }),
    ];

    subscription.current = {
      session,
      dispose: () => {
        generation += 1;
        window.clearInterval(refresh);
        for (const stop of unsubscribe) stop();
        session.disconnect();
      },
    };
    setLobby({ session, invitation, room: session.room, connection: session.state, received: [] });
    if (session.state === 'connected') onConnection('connected');
  }

  async function run(action: () => void | Promise<void>) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setNotice('');
    setError('');
    try {
      await action();
    } catch (failure) {
      setError(roomErrorMessage(failure));
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  return {
    lobby, signedIn, busy, notice, error, setError, setNotice,
    login: (passphrase: string) => run(async () => {
      await sdk.login(passphrase);
      setSignedIn(true);
      setNotice('Signed in. Create a room to get your invite link.');
    }),
    logout: () => run(async () => {
      await sdk.logout();
      setSignedIn(false);
    }),
    create: () => run(async () => {
      const { session, invitation } = await sdk.createRoom();
      attach(session, invitation);
    }),
    join: (code: string, clearCode: () => void) => run(async () => {
      const { session } = await sdk.joinRoom(code);
      attach(session);
      clearCode();
    }),
    toggleReady: (session: RoomSession) => run(async () => {
      const ready = session.seat === 'owner' ? session.room.ownerReady : session.room.guestReady;
      await session.setReady(!ready);
    }),
    renew: (session: RoomSession) => run(async () => {
      update(session, { invitation: await sdk.renewInvitation(session.room.roomId) });
      setNotice('New invite link ready to share.');
    }),
    reconnect: (session: RoomSession) => run(async () => {
      await session.reconnect();
      setNotice('Reconnecting to the other player.');
    }),
    leave: (session: RoomSession) => run(async () => {
      await session.leave();
      setNotice('You left the room.');
    }),
    ping: (session: RoomSession) => run(async () => {
      const ping = await session.ping();
      if (session.state === 'connected') update(session, { ping });
    }),
    send: (session: RoomSession, text: string, clearText: () => void) => {
      const result = session.send({ kind: 'text', value: text }, 'reliable');
      if (!result.ok) {
        setError(describeRoomError(result.reason, 'The message could not be sent. Try again.'));
        return;
      }
      clearText();
      setNotice('Test message sent.');
      setError('');
    },
  };
}
