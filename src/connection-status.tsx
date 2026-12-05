import type { RoomSession } from 'backyard-connect/rooms';

export type PeerPath = Awaited<ReturnType<RoomSession['getIcePath']>>;

export function PeerStatus({ state, waitingForGuest, label }: {
  state: RoomSession['state']; waitingForGuest?: boolean; label: string;
}) {
  const text = waitingForGuest ? 'Waiting for a guest' : {
    connected: 'Connected', connecting: 'Connecting', failed: 'Connection failed',
    disconnected: 'Disconnected', closed: 'Room closed',
  }[state];
  return <span className="connection" data-connected={state === 'connected' && !waitingForGuest} role="status" aria-label={label}>{text}</span>;
}

export function PeerStats({ path, ping }: { path: PeerPath; ping?: number }) {
  const relay = path?.localCandidateType === 'relay' || path?.remoteCandidateType === 'relay';
  return <>
    <span>Path <output aria-label="Connection path" aria-live="off" title={path ? `${path.localCandidateType} / ${path.remoteCandidateType}` : undefined}>{path ? relay ? 'TURN relay' : 'Direct WebRTC' : 'Unknown'}</output></span>
    <span>Ping <output aria-label="Round-trip time" aria-live="off">{ping === undefined ? '—' : `${ping.toFixed(1)} ms`}</output></span>
  </>;
}
