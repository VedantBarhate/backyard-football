import { Readable } from 'node:stream';
import { createMemoryStore } from 'backyard-connect/adapters/memory';
import { createBackend, createGuestTokenKey, createPassphraseVerifier } from 'backyard-connect/core/server';
import { createRoomsHandler } from 'backyard-connect/rooms/server';
import type { Plugin } from 'vite';

export function localRooms(passphrase: string | undefined): Plugin {
  return {
    name: 'backyard-football-local-rooms',
    apply: 'serve',
    async configureServer(server) {
      if (!passphrase || passphrase.length < 12) {
        throw new Error('Set BACKYARD_OWNER_PASSPHRASE to at least 12 characters in .env.local.');
      }

      const ownerPassphraseVerifier = await createPassphraseVerifier(passphrase);
      const store = createMemoryStore();
      const backend = createBackend({ store, ownerPassphraseVerifier, guestTokenKey: createGuestTokenKey() });
      const subjects = new WeakMap<Request, string>();
      let rooms: { origin: string; handle: ReturnType<typeof createRoomsHandler> } | undefined;
      server.httpServer?.once('close', () => store.dispose());

      server.middlewares.use(async (incoming, outgoing, next) => {
        if (incoming.url !== '/api/rooms') {
          next();
          return;
        }
        try {
          if (!rooms) {
            const address = server.httpServer?.address();
            if (!address || typeof address === 'string') throw new Error('Local Rooms requires a TCP listener');
            const origin = `http://127.0.0.1:${address.port}`;
            const handle = createRoomsHandler({ backend, store, origin, rateLimitSubject: (request) => subjects.get(request) ?? 'loopback' });
            rooms = { origin, handle };
          }
          const headers = new Headers();
          for (const [name, values] of Object.entries(incoming.headersDistinct)) {
            for (const value of values ?? []) headers.append(name, value);
          }
          const options: RequestInit & { duplex?: 'half' } = {
            method: incoming.method,
            headers,
          };
          if (incoming.method !== 'GET' && incoming.method !== 'HEAD') {
            options.body = Readable.toWeb(incoming) as ReadableStream<Uint8Array>;
            options.duplex = 'half';
          }
          const request = new Request(`${rooms.origin}/api/rooms`, options);
          subjects.set(request, incoming.socket.remoteAddress ?? 'loopback');
          const response = await rooms.handle(request);
          for (const [name, value] of response.headers) {
            if (name !== 'set-cookie') outgoing.setHeader(name, value);
          }
          const cookies = response.headers.getSetCookie();
          if (cookies.length) outgoing.setHeader('Set-Cookie', cookies);
          outgoing.statusCode = response.status;
          outgoing.end(new Uint8Array(await response.arrayBuffer()));
        } catch {
          if (!outgoing.headersSent) {
            outgoing.writeHead(500, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
          }
          outgoing.end('{"error":"unavailable"}');
        }
      });
    },
  };
}
