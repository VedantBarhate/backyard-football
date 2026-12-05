import { useCallback, useEffect, useRef, useState } from 'react';
import { RoomsError, type GuestAccess, type Invite, type RoomSession, type RoomView } from 'backyard-connect/rooms';
import type { PeerPath } from './connection-status';
import { readSavedRoom, rememberRoom } from './room-recovery';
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

export function useLobby(origin: string, hasInvite: boolean) {
  const [sdk] = useState(() => createFootballRooms(origin));
  const [lobby, setLobby] = useState<Lobby>();
  const [signedIn, setSignedIn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [canRecover, setCanRecover] = useState(false);
  const subscription = useRef<{ session: RoomSession; dispose: () => void } | undefined>(undefined);
  const inFlight = useRef(false);
  const suspending = useRef(false);

  const update = useCallback((session: RoomSession, changes: Partial<Omit<Lobby, 'session'>>) => {
    setLobby((current) => current?.session === session ? { ...current, ...changes } : current);
  }, []);

  const attach = useCallback((session: RoomSession, invitation?: Invite, access?: GuestAccess) => {
    if (suspending.current) {
      session.disconnect();
      return;
    }
    subscription.current?.dispose();
    if (session.seat === 'owner') rememberRoom({ seat: 'owner', roomId: session.room.roomId });
    else if (access) rememberRoom({ seat: 'guest', roomId: access.roomId, token: access.token });
    setCanRecover(false);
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
        if (!suspending.current) rememberRoom(null);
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
  }, [update]);

  const run = useCallback(async (action: () => void | Promise<void>) => {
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
  }, []);

  const recoverRoom = useCallback(() => {
    const saved = readSavedRoom();
    if (!saved || subscription.current) return;
    void run(async () => {
      setNotice('Checking your previous room…');
      setCanRecover(false);
      try {
        if (saved.seat === 'guest') {
          const session = await sdk.resumeGuest(saved);
          attach(session, undefined, saved);
          setNotice('Room restored. Mark ready once the connection returns.');
        } else {
          const previous = await sdk.resumeOwner(saved.roomId);
          try { await previous.leave(); }
          finally { previous.disconnect(); }
          rememberRoom(null);
          setSignedIn(true);
          setNotice('Refreshing ended the previous match. Create a new room to play again.');
        }
      } catch (failure) {
        setNotice('');
        if (failure instanceof RoomsError && [401, 403, 404, 410].includes(failure.status)) {
          rememberRoom(null);
          setError('The previous room is unavailable. Sign in or use a new invite.');
        } else {
          setCanRecover(true);
          setError('Could not recover the room. Retry or use a new invite.');
        }
      }
    });
  }, [attach, run, sdk]);

  useEffect(() => {
    suspending.current = false;
    const restore = window.setTimeout(() => { if (!hasInvite) recoverRoom(); }, 0);
    const disconnect = () => {
      suspending.current = true;
      subscription.current?.session.disconnect();
    };
    const show = (event: PageTransitionEvent) => {
      suspending.current = false;
      if (event.persisted) recoverRoom();
    };
    window.addEventListener('pagehide', disconnect);
    window.addEventListener('pageshow', show);
    return () => {
      suspending.current = true;
      window.clearTimeout(restore);
      window.removeEventListener('pagehide', disconnect);
      window.removeEventListener('pageshow', show);
      subscription.current?.dispose();
      subscription.current = undefined;
    };
  }, [hasInvite, recoverRoom]);

  return {
    lobby, signedIn, busy, notice, error, setError, setNotice, canRecover, recoverRoom,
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
      const { session, access } = await sdk.joinRoom(code);
      attach(session, undefined, access);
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
