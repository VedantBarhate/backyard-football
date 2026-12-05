import { createRoomsClient, RoomsError } from 'backyard-connect/rooms';

const messages: Record<string, string> = {
  'invalid-invite': 'That invitation is invalid or has expired.',
  occupied: 'This room already has a guest.',
  unauthorized: 'The passphrase is incorrect or the session has ended.',
  'rate-limited': 'Too many requests. Wait a moment and try again.',
  'network-error': 'Could not reach the Rooms server. Try again.',
  'configuration-unavailable': 'Rooms is unavailable. Ask the host to check the deployment settings.',
  'not-found': 'This room has ended.',
  'room-expired': 'This room has expired.',
  'signaling-window-expired': 'Connection setup timed out. Try reconnecting.',
  'turn-unavailable': 'The relay is unavailable. Rooms is trying a direct connection.',
  'not-connected': 'The peer connection is unavailable. Wait for it to reconnect.',
  backpressure: 'The connection is busy. Try sending again shortly.',
};

export function describeRoomError(code: string, fallback: string): string {
  return Object.hasOwn(messages, code) ? messages[code] : fallback;
}

export function roomErrorMessage(error: unknown): string {
  return error instanceof RoomsError
    ? describeRoomError(error.code, 'Rooms could not complete the request. Try again.')
    : 'Could not complete the action. Try again.';
}

export function createFootballRooms(origin: string) {
  return createRoomsClient({
    peer: {
      unreliable: true,
      maxPayloadBytes: 4 * 1024,
      maxBufferedBytes: 24 * 1024,
      iceServers: new URL(origin).protocol === 'https:' ? [{ urls: 'stun:stun.l.google.com:19302' }] : [],
    },
  });
}

export function invitationLink(origin: string, code: string): string {
  const url = new URL('/', origin);
  url.hash = new URLSearchParams({ invite: code }).toString();
  return url.href;
}

function inviteFromHash(hash: string): string | undefined {
  return new URLSearchParams(hash.slice(1)).get('invite')?.trim() || undefined;
}

export function initialInvite(url: URL): { code?: string; cleanUrl?: string } {
  const code = inviteFromHash(url.hash);
  if (code === undefined) return {};
  const clean = new URL(url);
  clean.hash = '';
  return { code, cleanUrl: clean.href };
}

export function pastedInvite(value: string, origin: string): string | undefined {
  const trimmed = value.trim();
  if (!/^https?:\/\//i.test(trimmed)) return trimmed || undefined;
  try {
    const url = new URL(trimmed);
    return url.origin === origin ? inviteFromHash(url.hash) : undefined;
  } catch {
    return undefined;
  }
}
