import type { GuestAccess } from 'backyard-connect/rooms';

export type SavedRoom = { seat: 'owner'; roomId: string } | ({ seat: 'guest' } & GuestAccess);
const KEY = 'backyard-football.room';

export function readSavedRoom(): SavedRoom | null {
  try {
    const raw = window.sessionStorage.getItem(KEY);
    if (!raw || raw.length > 512) return null;
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== 'object' || !('roomId' in value) || typeof value.roomId !== 'string'
      || !/^[0-9a-f-]{36}$/.test(value.roomId) || !('seat' in value)) return null;
    if (value.seat === 'owner') return { seat: 'owner', roomId: value.roomId };
    if (value.seat === 'guest' && 'token' in value && typeof value.token === 'string' && /^[\w.-]{1,256}$/.test(value.token)) {
      return { seat: 'guest', roomId: value.roomId, token: value.token };
    }
  } catch { /* Storage can be blocked without preventing normal play. */ }
  return null;
}

export function rememberRoom(room: SavedRoom | null) {
  try {
    if (room) window.sessionStorage.setItem(KEY, JSON.stringify(room));
    else window.sessionStorage.removeItem(KEY);
  } catch { /* Reload recovery is optional when storage is unavailable. */ }
}
