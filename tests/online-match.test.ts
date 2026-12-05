import { describe, expect, it } from 'vitest';
import { createMatch, IDLE_INPUT } from '../src/game/engine';
import { BALL, MATCH, PITCH } from '../src/game/rules';
import { OnlineMatch } from '../src/multiplayer/match';
import { packFrame, packInput, PROTOCOL, readPacket, type FootballPacket } from '../src/multiplayer/protocol';

type Transport = ConstructorParameters<typeof OnlineMatch>[0];
type Receive = Parameters<Transport['onMessage']>[0];
type OnState = Parameters<Transport['onStateChange']>[0];

class Port implements Transport {
  state: Transport['state'] = 'connected';
  deliveryModes = new Set<'unreliable' | 'reliable'>(['unreliable', 'reliable']);
  private messages = new Set<Receive>();
  private states = new Set<OnState>();
  readonly sent: Array<{ packet: FootballPacket; delivery: 'reliable' | 'unreliable' }> = [];
  outgoing: typeof this.sent = [];

  constructor(readonly seat: Transport['seat'], readonly room: Transport['room']) {}

  onMessage(receive: Receive) {
    this.messages.add(receive);
    return () => { this.messages.delete(receive); };
  }

  onStateChange(receive: OnState) {
    this.states.add(receive);
    return () => { this.states.delete(receive); };
  }

  change(state: Transport['state']) {
    this.state = state;
    for (const receive of this.states) receive(state);
  }

  send(...[payload, delivery = 'reliable']: Parameters<Transport['send']>): ReturnType<Transport['send']> {
    if (this.state !== 'connected') return { ok: false, reason: 'not-connected' };
    const packet = payload.kind === 'json' ? readPacket(payload.value) : null;
    if (!packet) throw new Error('Invalid outbound packet');
    const event = { packet, delivery };
    this.sent.push(event);
    this.outgoing.push(event);
    return { ok: true };
  }

  receive(packet: FootballPacket, delivery: 'reliable' | 'unreliable' = 'reliable') {
    if (this.state !== 'connected') return;
    for (const receive of this.messages) receive({ kind: 'json', value: packet }, delivery);
  }
}

function pair() {
  const room: Transport['room'] = {
    roomId: 'game-test', guestPresent: true, ownerReady: false, guestReady: false, allReady: false, expiresAtMs: 500_000,
  };
  const owner = new Port('owner', room);
  const visitor = new Port('guest', room);
  const host = new OnlineMatch(owner, () => {});
  const guest = new OnlineMatch(visitor, () => {});
  let now = 0;
  let deliverGuest = true;

  function advance(frames: number) {
    for (let index = 0; index < frames; index += 1) {
      now += 1000 / 60;
      host.frame(now, () => IDLE_INPUT);
      guest.frame(now, () => IDLE_INPUT);
      for (const { packet, delivery } of owner.outgoing.splice(0)) visitor.receive(packet, delivery);
      if (deliverGuest) {
        for (const { packet, delivery } of visitor.outgoing.splice(0)) owner.receive(packet, delivery);
      } else visitor.outgoing.length = 0;
    }
  }

  return {
    owner, visitor, host, guest, room, advance,
    play() { room.ownerReady = room.guestReady = room.allReady = true; advance(220); },
    dropGuestPackets() { deliverGuest = false; },
  };
}

const epoch = '4f46a5ac-a0c5-4b7b-873d-e9d84cef088a';

describe('Football wire protocol', () => {
  it('accepts bounded controls and rejects invalid axes, mixed authority, and incompatible versions', () => {
    const input = { v: PROTOCOL, t: 'input', epoch, seq: 1, at: 8, input: packInput({ ...IDLE_INPUT, x: 1 }) };
    expect(readPacket(input)).toEqual(input);
    expect(readPacket({ ...input, input: [Infinity, 0, false, false, false] })).toBeNull();
    expect(readPacket({ ...input, score: [9, 9] })).toBeNull();
    expect(readPacket({ ...input, seq: -1 })).toBeNull();
    expect(readPacket({ ...input, v: PROTOCOL + 1 })).toBeNull();
  });

  it('requires three valid footballers per team, valid active players and bounded clocks', () => {
    const frame = packFrame(createMatch());
    const snapshot = { v: PROTOCOL, t: 'state', epoch, seq: 1, tick: 0, ack: 0, frame };
    expect(readPacket(snapshot)).toEqual(snapshot);
    expect(readPacket({ ...snapshot, frame: { ...frame, blue: [frame.blue[0]] } })).toBeNull();
    expect(readPacket({ ...snapshot, frame: { ...frame, active: [3, 0] } })).toBeNull();
    expect(readPacket({ ...snapshot, frame: { ...frame, clock: 99_999 } })).toBeNull();
  });
});

describe('Rooms match synchronization', () => {
  it('waits for both ready, sends gameplay at bounded rates, and synchronizes the final score', () => {
    const fixture = pair();
    fixture.room.ownerReady = true;
    fixture.advance(60);
    expect(fixture.host.view().match).toBeNull();
    expect(fixture.guest.view().match).toBeNull();
    fixture.play();
    expect(fixture.host.view().match?.phase).toBe('playing');
    expect(fixture.guest.view().match?.phase).toBe('playing');
    const hostStart = fixture.owner.sent.length;
    const guestStart = fixture.visitor.sent.length;
    fixture.advance(180);
    const states = fixture.owner.sent.slice(hostStart).filter(({ packet }) => packet.t === 'state');
    const inputs = fixture.visitor.sent.slice(guestStart).filter(({ packet }) => packet.t === 'input');
    expect(states).toHaveLength(60);
    expect(states.every(({ delivery }) => delivery === 'unreliable')).toBe(true);
    expect(inputs).toHaveLength(90);
    expect(inputs.every(({ delivery }) => delivery === 'reliable')).toBe(true);
    const match = fixture.host.view().match!;
    Object.assign(match.ball, { x: PITCH.width + BALL.radius - 1, vx: BALL.speed });
    match.clockTicks = 1;
    fixture.advance(10);
    expect(fixture.guest.view().match).toMatchObject({ phase: 'full-time', clockTicks: 0, score: { blue: 1, red: 0 } });
    expect(fixture.owner.sent.some(({ packet, delivery }) => packet.t === 'state' && packet.frame.phase === 'full-time' && delivery === 'reliable')).toBe(true);
  });

  it('rejects guest state and duplicate or old-epoch actions and expires held input', () => {
    const fixture = pair();
    fixture.play();
    const active = fixture.owner.sent.find(({ packet }) => packet.t === 'sync')?.packet;
    if (active?.t !== 'sync') throw new Error('Expected sync');
    const match = fixture.host.view().match!;
    fixture.owner.receive({ v: PROTOCOL, t: 'state', seq: 999, epoch: active.epoch, tick: 1, ack: 0, frame: { ...packFrame(match), score: [9, 9] } });
    expect(match.score).toEqual({ blue: 0, red: 0 });
    const latest = fixture.visitor.sent.map(({ packet }) => packet).reverse().find((packet) => packet.t === 'input');
    if (!latest) throw new Error('Expected guest inputs');
    fixture.dropGuestPackets();
    fixture.owner.receive({ ...latest, epoch, seq: latest.seq + 1, input: packInput({ ...IDLE_INPUT, switchPlayer: true }) });
    fixture.owner.receive({ ...latest, at: 0, seq: latest.seq + 1, input: packInput({ ...IDLE_INPUT, switchPlayer: true }) });
    fixture.owner.receive({ ...latest, input: packInput({ ...IDLE_INPUT, switchPlayer: true }) });
    fixture.advance(2);
    expect(match.controls.red.index).toBe(0);
    fixture.owner.receive({ ...latest, seq: latest.seq + 1, input: packInput({ ...IDLE_INPUT, x: 1, switchPlayer: true }) });
    fixture.advance(3);
    expect(match.controls.red.index).toBe(1);
    expect(match.players.red[1].vx).toBeGreaterThan(0);
    fixture.owner.receive({ ...latest, seq: latest.seq + 1, input: packInput({ ...IDLE_INPUT, switchPlayer: true }) });
    fixture.advance(3);
    expect(match.controls.red.index).toBe(1);
    fixture.advance(60);
    expect(match.players.red[1].vx).toBeLessThan(1);
  });

  it('pauses across a lost channel and resynchronizes the same match after both players ready again', () => {
    const fixture = pair();
    fixture.play();
    const initial = fixture.host.view().match!;
    initial.score.red = 1;
    const elapsed = initial.clockTicks;
    fixture.owner.change('disconnected');
    fixture.visitor.change('disconnected');
    fixture.room.allReady = fixture.room.ownerReady = fixture.room.guestReady = false;
    fixture.advance(80);
    expect(fixture.host.view().waiting).toBe(true);
    expect(initial.clockTicks).toBe(elapsed);
    fixture.owner.change('connected');
    fixture.visitor.change('connected');
    fixture.advance(100);
    expect(initial.clockTicks).toBe(elapsed);
    fixture.room.allReady = fixture.room.ownerReady = fixture.room.guestReady = true;
    fixture.advance(40);
    expect(fixture.host.view().waiting).toBe(false);
    expect(fixture.guest.view().match?.score.red).toBe(1);
    expect(initial.clockTicks).toBeLessThan(elapsed);
  });

  it('uses capped reliable snapshots when unordered delivery is unavailable', () => {
    const fixture = pair();
    fixture.owner.deliveryModes.delete('unreliable');
    fixture.play();
    const start = fixture.owner.sent.length;
    fixture.advance(180);
    const snapshots = fixture.owner.sent.slice(start).filter(({ packet }) => packet.t === 'state');
    expect(snapshots).toHaveLength(45);
    expect(snapshots.every(({ delivery }) => delivery === 'reliable')).toBe(true);
  });

  it('ends an interrupted match when the reconnect grace period expires', () => {
    const fixture = pair();
    fixture.play();
    fixture.owner.change('disconnected');
    fixture.visitor.change('disconnected');
    fixture.advance(1790);
    expect(fixture.host.view().match).not.toBeNull();
    fixture.advance(15);
    expect(fixture.host.view()).toMatchObject({ match: null, notice: 'The match ended because reconnection timed out.' });
    expect(fixture.guest.view().match).toBeNull();
  });

  it('shares the countdown and starts each rematch with a fresh epoch, lineup, clock, and score', () => {
    const fixture = pair();
    fixture.play();
    const first = fixture.owner.sent.map(({ packet }) => packet).find((packet) => packet.t === 'sync');
    if (!first) throw new Error('Expected kickoff sync');
    const match = fixture.host.view().match!;
    match.score.red = 2;
    match.players.blue[0].x += 35;
    match.clockTicks = 1;
    fixture.advance(2);
    expect(fixture.guest.view().match).toMatchObject({ phase: 'full-time', phaseTicks: MATCH.resultTicks, score: { red: 2 } });
    fixture.advance(240);
    expect(fixture.host.view().match?.phase).toBe('full-time');
    expect(fixture.guest.view().match?.phaseTicks).toBeLessThanOrEqual(120);
    fixture.advance(65);
    const next = fixture.owner.sent.map(({ packet }) => packet).find((packet) => packet.t === 'sync' && packet.replaces === first.epoch);
    if (next?.t !== 'sync') throw new Error('Expected rematch sync');
    expect(next.epoch).not.toBe(first.epoch);
    for (const side of [fixture.host, fixture.guest]) {
      expect(side.view().match).toMatchObject({ phase: 'countdown', clockTicks: MATCH.playTicks, score: { red: 0, blue: 0 } });
      expect(side.view().match?.players.blue[0].x).toBeCloseTo(createMatch().players.blue[0].x, 1);
    }

    fixture.advance(200);
    fixture.host.view().match!.clockTicks = 1;
    fixture.advance(306);
    expect(fixture.guest.view().match).toMatchObject({ phase: 'countdown', clockTicks: MATCH.playTicks });
    expect(fixture.owner.sent.some(({ packet }) => packet.t === 'sync' && packet.replaces === next.epoch)).toBe(true);
  });

  it('freezes the result countdown across a disconnect and resumes it after both players ready again', () => {
    const fixture = pair();
    fixture.play();
    const match = fixture.host.view().match!;
    match.clockTicks = 1;
    fixture.advance(80);
    const remaining = match.phaseTicks;
    fixture.owner.change('disconnected');
    fixture.visitor.change('disconnected');
    fixture.room.allReady = fixture.room.ownerReady = fixture.room.guestReady = false;
    fixture.advance(400);
    expect(match.phaseTicks).toBe(remaining);
    fixture.owner.change('connected');
    fixture.visitor.change('connected');
    fixture.advance(30);
    expect(match.phaseTicks).toBe(remaining);
    fixture.room.allReady = fixture.room.ownerReady = fixture.room.guestReady = true;
    fixture.advance(30);
    expect(fixture.guest.view().match?.phase).toBe('full-time');
    expect(match.phaseTicks).toBeLessThan(remaining);
  });
});
