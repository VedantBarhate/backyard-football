import type { RoomSession } from 'backyard-connect/rooms';
import { createMatch, IDLE_INPUT, predictMovement, setPaused, stepMatch, type Input, type MatchState } from '../game/engine';
import { MATCH, TICK_RATE, TICK_SECONDS } from '../game/rules';
import { correctedPosition, reconcilePosition, SnapshotPlayback, type PositionCorrection } from './playback';
import {
  INPUT_HZ, INPUT_TTL_MS, MAX_ACTION_AGE, MAX_INPUT_AGE, PROTOCOL, RELIABLE_SNAPSHOT_HZ, SNAPSHOT_HZ,
  packFrame, packInput, readPacket, unpackFrame, unpackInput, type FootballPacket,
} from './protocol';

type Transport = Pick<RoomSession, 'seat' | 'room' | 'state' | 'deliveryModes' | 'send' | 'onMessage' | 'onStateChange'>;
type StatePacket = Extract<FootballPacket, { t: 'state' }>;
type Prediction = { seq: number; samples: Input[] };
const RECONNECT_MS = 30_000;
const CONTROL_INTERVAL = 250;
const HANDSHAKE_NOTICE_MS = 8_000;
const STEP_MS = TICK_SECONDS * 1000;
const PREDICTION_PACKETS = 12;
const PREDICTION_TICKS = 18;
const ACTION_TTL_MS = 150;

export interface OnlineView {
  match: MatchState | null;
  waiting: boolean;
  notice: string;
}

function combine(previous: Input, latest: Input): Input {
  return { ...latest, shootReleased: previous.shootReleased || latest.shootReleased, switchPlayer: previous.switchPlayer || latest.switchPlayer };
}

function blendPose<T extends MatchState['ball']>(before: T, after: T, alpha: number): T {
  return { ...after, x: before.x + (after.x - before.x) * alpha, y: before.y + (after.y - before.y) * alpha };
}

export class OnlineMatch {
  readonly host: boolean;
  private link = '';
  private peer = '';
  private verified = false;
  private helloPending = false;
  private epoch = '';
  private replaces: string | null = null;
  private running = false;
  private hostHidden = false;
  private match: MatchState | null = null;
  private deadline: number | undefined;
  private waitForUnready = false;
  private notice = '';
  private readySince: number | undefined;
  private now = 0;
  private accumulator = 0;
  private lastFrame: number | undefined;
  private nextHello = 0;
  private nextSync = 0;
  private tick = 0;
  private playingFrom = 0;
  private stateSeq = 0;
  private lastStateAt = -Infinity;
  private lastStatus = '';
  private inputSeq = 0;
  private appliedInput = 0;
  private lastInputAt = -Infinity;
  private inputWindow = 0;
  private inputsInWindow = 0;
  private input: Input = IDLE_INPUT;
  private samples: Input[] = [];
  private lastInputAttempt = -Infinity;
  private unsentActions: { input: Input; expires: number } | undefined;
  private predictions: Prediction[] = [];
  private playback = new SnapshotPlayback();
  private correction: PositionCorrection | undefined;
  private unsubscribe: (() => void)[];

  constructor(private session: Transport, private clearInput: () => void) {
    this.host = session.seat === 'owner';
    this.unsubscribe = [session.onMessage((message) => {
      if (message.kind !== 'json' || !this.link || session.state !== 'connected') return;
      const packet = readPacket(message.value);
      if (packet) this.receive(packet);
    }), session.onStateChange((state) => {
      if (state !== 'connected') this.loseLink();
    })];
  }

  dispose() {
    for (const stop of this.unsubscribe) stop();
    this.clearInput();
  }

  view(): OnlineView {
    return { match: this.match, waiting: !this.running, notice: this.notice };
  }

  canControl() {
    return this.running && this.match?.phase === 'playing' && !this.match.paused && this.session.state === 'connected';
  }

  releaseControls() {
    this.clearPrediction();
    if (!this.host && this.canControl()) {
      this.samples.push(IDLE_INPUT);
      this.sendInput();
    }
  }

  setVisible(visible: boolean) {
    if (!visible) this.releaseControls();
    if (!this.host || this.hostHidden === !visible) return;
    this.hostHidden = !visible;
    this.lastFrame = undefined;
    this.accumulator = 0;
    if (!this.running || !this.match) return;

    this.clearPrediction();
    this.input = IDLE_INPUT;
    this.lastInputAt = -Infinity;
    // Movement and shot events tied to the pre-pause tick must not cross the visibility pause.
    this.playingFrom = this.tick + 1;
    setPaused(this.match, !visible);
    if (this.session.state === 'connected') this.broadcast();
  }

  private clearPrediction() {
    this.clearInput();
    // The next reliable input publishes neutral axes and discards any unsent action.
    this.samples = [];
    this.predictions = [];
    this.unsentActions = undefined;
    this.correction = undefined;
  }

  frame(now: number, sample: () => Input) {
    const elapsed = Math.min(100, Math.max(0, now - (this.lastFrame ?? now)));
    this.now = now;
    this.lastFrame = now;
    if (!this.session.room.guestPresent && this.match) {
      this.abort('The other player left the match.');
    }
    if (this.deadline !== undefined && now >= this.deadline) this.abort('The match ended because reconnection timed out.');
    if (this.session.state !== 'connected') {
      this.loseLink();
      return;
    }
    if (!this.link) this.link = crypto.randomUUID();
    if ((!this.verified || this.helloPending) && now >= this.nextHello) this.hello();
    if (!this.match && !this.verified && this.session.room.allReady) {
      this.readySince ??= now;
      if (now - this.readySince >= HANDSHAKE_NOTICE_MS) this.notice = 'Could not confirm a compatible match. Reload both pages or reconnect.';
    } else {
      this.readySince = undefined;
    }

    if (this.waitForUnready && !this.session.room.allReady) this.waitForUnready = false;
    if (this.host && this.verified && !this.running && !this.waitForUnready && this.session.room.allReady && now >= this.nextSync) {
      this.synchronize();
    }
    if (!this.running || !this.match) {
      this.accumulator = 0;
      return;
    }
    if (this.host && this.match.paused) {
      this.broadcast();
      return;
    }

    this.accumulator += elapsed;
    while (this.accumulator >= STEP_MS) {
      if (this.host) this.stepHost(sample);
      else if (this.canControl()) this.samples.push(sample());
      this.accumulator -= STEP_MS;
    }
    if (this.host) {
      if (this.match.phase === 'full-time' && this.match.phaseTicks === 0 && this.session.room.allReady) {
        const completed = this.epoch;
        this.resetStreams();
        this.replaces = completed;
        this.match = null;
        this.synchronize();
      } else {
        this.broadcast();
      }
    } else if (this.canControl() && now - this.lastInputAttempt >= 1000 / INPUT_HZ - 0.8) {
      this.sendInput();
    }
  }

  presentation(now: number): MatchState | null {
    const match = this.match;
    if (this.host || !this.running || match?.phase !== 'playing' || match.paused) return match;

    const { from, to, alpha } = this.playback.sample(now) ?? { from: match, to: match, alpha: 0 };
    const red = to.players.red.map((player, index) => blendPose(from.players.red[index], player, alpha));
    red[match.controls.red.index] = correctedPosition(this.predictedPlayer(match), this.correction, now);
    return {
      ...match,
      players: { blue: to.players.blue.map((player, index) => blendPose(from.players.blue[index], player, alpha)), red },
      ball: blendPose(from.ball, to.ball, alpha),
    };
  }

  private predictedPlayer(match: MatchState) {
    const player = { ...match.players.red[match.controls.red.index] };
    const pending = this.predictions.flatMap(({ samples }) => samples).concat(this.samples);
    for (const input of pending.slice(-PREDICTION_TICKS)) predictMovement(player, input);
    return player;
  }

  private send(packet: FootballPacket, delivery: 'reliable' | 'unreliable' = 'reliable') {
    return this.session.send({ kind: 'json', value: packet }, delivery).ok;
  }

  private hello() {
    this.nextHello = this.now + CONTROL_INTERVAL;
    this.helloPending = !this.send({ v: PROTOCOL, t: 'hello', link: this.link, echo: this.peer || null });
  }

  private resetStreams() {
    this.epoch = '';
    this.replaces = null;
    this.running = false;
    this.accumulator = 0;
    this.stateSeq = 0;
    this.lastStateAt = -Infinity;
    this.lastStatus = '';
    this.inputSeq = 0;
    this.appliedInput = 0;
    this.lastInputAt = -Infinity;
    this.inputWindow = this.now;
    this.inputsInWindow = 0;
    this.input = IDLE_INPUT;
    this.playback.clear();
    this.lastInputAttempt = -Infinity;
    this.nextSync = this.now;
    this.clearPrediction();
  }

  private loseLink() {
    if (!this.link) return;
    this.link = '';
    this.peer = '';
    this.verified = false;
    this.helloPending = false;
    this.nextHello = this.now;
    this.resetStreams();
    if (this.match) {
      setPaused(this.match, true);
      this.deadline ??= this.now + RECONNECT_MS;
    }
  }

  private abort(notice: string) {
    this.resetStreams();
    this.match = null;
    this.deadline = undefined;
    this.waitForUnready = true;
    this.notice = notice;
  }

  private synchronize() {
    if (!this.epoch) {
      if (!this.match) {
        this.match = createMatch();
        this.tick = 0;
        this.playingFrom = 0;
      }
      setPaused(this.match, true);
      this.epoch = crypto.randomUUID();
      this.deadline ??= this.now + RECONNECT_MS;
      this.notice = '';
    }
    if (!this.match) return;
    this.nextSync = this.now + CONTROL_INTERVAL;
    this.send({ v: PROTOCOL, t: 'sync', epoch: this.epoch, replaces: this.replaces, host: this.link, guest: this.peer, tick: this.tick, frame: packFrame(this.match) });
  }

  private receive(packet: FootballPacket) {
    if (packet.t === 'hello') {
      const changed = this.peer !== packet.link;
      if (changed && this.peer) {
        this.resetStreams();
        this.verified = false;
        if (this.match) {
          setPaused(this.match, true);
          this.deadline ??= this.now + RECONNECT_MS;
        }
      }
      this.peer = packet.link;
      const firstConfirmation = !this.verified && packet.echo === this.link;
      if (firstConfirmation) this.verified = true;
      if (changed || firstConfirmation || packet.echo !== this.link) this.hello();
      return;
    }
    if (!this.peer) return;
    if (packet.t === 'sync') {
      if (this.host || this.waitForUnready || packet.host !== this.peer || packet.guest !== this.link || !this.session.room.guestReady) return;
      if (this.epoch !== packet.epoch) {
        if (this.epoch && (packet.replaces !== this.epoch || this.match?.phase !== 'full-time' || packet.frame.phase !== 'countdown')) return;
        this.resetStreams();
        this.epoch = packet.epoch;
        this.tick = packet.tick;
        this.match = unpackFrame(packet.frame);
        this.deadline ??= this.now + RECONNECT_MS;
        this.notice = '';
      }
      this.send({ v: PROTOCOL, t: 'ack', epoch: this.epoch });
      return;
    }
    if (!this.epoch || packet.epoch !== this.epoch || !this.match) return;
    if (packet.t === 'ack' && this.host && !this.running && this.session.room.allReady) {
      this.running = true;
      this.deadline = undefined;
      setPaused(this.match, this.hostHidden);
      return;
    }
    if (packet.t === 'input' && this.host && this.canControl()) this.receiveInput(packet);
    if (packet.t === 'state' && !this.host) this.receiveState(packet);
  }

  private receiveInput(packet: Extract<FootballPacket, { t: 'input' }>) {
    if (packet.seq <= this.inputSeq || packet.at > this.tick || packet.at < this.playingFrom || this.tick - packet.at > MAX_INPUT_AGE) return;
    if (this.now - this.inputWindow >= 1000) {
      this.inputWindow = this.now;
      this.inputsInWindow = 0;
    }
    if (this.inputsInWindow >= 90) return;
    this.inputsInWindow += 1;
    this.inputSeq = packet.seq;
    this.lastInputAt = this.now;
    const input = unpackInput(packet.input);
    if (this.tick - packet.at > MAX_ACTION_AGE) {
      input.shootReleased = false;
      input.switchPlayer = false;
    }
    this.input = combine(this.input, input);
  }

  private receiveState(packet: StatePacket) {
    if (packet.seq <= this.stateSeq || packet.tick < this.tick || packet.ack > this.inputSeq) return;
    this.stateSeq = packet.seq;
    this.tick = packet.tick;
    const match = unpackFrame(packet.frame);
    const last = this.match;
    const samePhase = last?.phase === match.phase && last.paused === match.paused;
    const samePlayer = samePhase && last.controls.red.index === match.controls.red.index;
    const visible = samePlayer && match.phase === 'playing' && !match.paused
      ? correctedPosition(this.predictedPlayer(last), this.correction, this.now) : undefined;
    if (!samePhase) {
      this.clearPrediction();
      this.playback.clear();
    } else if (!samePlayer) {
      this.predictions = [];
      this.correction = undefined;
    }
    this.predictions = this.predictions.filter(({ seq }) => seq > packet.ack);
    if (match.phase === 'playing' && !match.paused) this.playback.push(packet.tick, this.now, match);
    if (visible) this.correction = reconcilePosition(visible, this.predictedPlayer(match), this.now);
    this.match = match;
    this.deadline = undefined;
    this.running = true;
  }

  private sendInput() {
    if (!this.samples.length) return;
    this.lastInputAttempt = this.now;
    const samples = this.samples.splice(0);
    const current = samples.reduce(combine, IDLE_INPUT);
    const pending = this.unsentActions && this.unsentActions.expires >= this.now ? this.unsentActions : undefined;
    const input = pending ? combine(pending.input, current) : current;
    const seq = this.inputSeq + 1;
    if (this.send({ v: PROTOCOL, t: 'input', epoch: this.epoch, seq, at: this.tick, input: packInput(input) })) {
      this.inputSeq = seq;
      this.unsentActions = undefined;
      this.predictions.push({ seq, samples });
      if (this.predictions.length > PREDICTION_PACKETS) this.predictions.shift();
    } else if (input.shootReleased || input.switchPlayer) {
      this.unsentActions = { input, expires: pending?.expires ?? this.now + ACTION_TTL_MS };
    }
  }

  private stepHost(sample: () => Input) {
    const match = this.match;
    if (!match) return;
    if (match.phase === 'full-time') {
      if (match.phaseTicks > 0 && this.lastStatus.startsWith('full-time:') && this.session.room.allReady) match.phaseTicks -= 1;
      return;
    }
    const phase: MatchState['phase'] = match.phase;
    if (this.now - this.lastInputAt > INPUT_TTL_MS) this.input = IDLE_INPUT;
    stepMatch(match, { blue: this.canControl() ? sample() : IDLE_INPUT, red: this.input });
    this.tick += 1;
    this.appliedInput = this.inputSeq;
    this.input = { ...this.input, shootReleased: false, switchPlayer: false };
    if (phase !== match.phase) {
      this.clearInput();
      this.input = IDLE_INPUT;
      if (match.phase === 'playing') this.playingFrom = this.tick;
      if (match.clockTicks === 0) match.phaseTicks = MATCH.resultTicks;
    }
  }

  private broadcast() {
    const match = this.match;
    if (!match) return;
    const status = `${match.phase}:${match.paused}:${match.phase === 'full-time' ? Math.ceil(match.phaseTicks / TICK_RATE) : ''}`;
    const critical = this.lastStatus !== status;
    const unordered = this.session.deliveryModes.has('unreliable');
    if (!critical && (match.paused || match.phase === 'full-time'
      || this.now - this.lastStateAt < 1000 / (unordered ? SNAPSHOT_HZ : RELIABLE_SNAPSHOT_HZ) - 0.8)) return;
    const seq = this.stateSeq + 1;
    if (this.send({ v: PROTOCOL, t: 'state', epoch: this.epoch, seq, tick: this.tick, ack: this.appliedInput, frame: packFrame(match) },
      critical || !unordered ? 'reliable' : 'unreliable')) {
      this.stateSeq = seq;
      this.lastStatus = status;
      this.lastStateAt = this.now;
    }
  }
}
