import type { RoomRole, RoomServerMessage } from './api';
import type { ClientSignal, SignalConnector, SignalHandlers } from './signal';

/**
 * Fakes for the practice room's tests: a signalling server that behaves
 * like the API's relay, and peer connections and streams that "connect"
 * once both sides have both descriptions.
 */

export class FakeTrack {
  enabled = true;
  muted = false;
  readyState: 'live' | 'ended' = 'live';
  onmute: (() => void) | null = null;
  onunmute: (() => void) | null = null;
  onended: (() => void) | null = null;
  constructor(readonly kind: 'audio' | 'video') {}
  stop(): void {
    this.readyState = 'ended';
  }
}

export class FakeStream {
  private tracks: FakeTrack[];
  constructor(tracks: FakeTrack[] = []) {
    this.tracks = [...tracks];
  }
  getTracks() {
    return this.tracks;
  }
  getAudioTracks() {
    return this.tracks.filter((t) => t.kind === 'audio');
  }
  getVideoTracks() {
    return this.tracks.filter((t) => t.kind === 'video');
  }
  addTrack(t: FakeTrack) {
    this.tracks.push(t);
  }
}

/** A signalling server in memory: welcome, peer-joined/left, relayed signals. */
export class FakeSignalServer {
  readonly log: { from: RoomRole; data: unknown }[] = [];
  private members = new Map<RoomRole, { name: string; handlers: SignalHandlers }>();

  connector(role: RoomRole, name: string): SignalConnector {
    return async (handlers) => {
      const other: RoomRole = role === 'owner' ? 'guest' : 'owner';
      this.members.set(role, { name, handlers });
      const peer = this.members.get(other);
      later(() =>
        handlers.onMessage({
          type: 'welcome',
          role,
          peer: peer ? { role: other, name: peer.name } : null,
        }),
      );
      if (peer) later(() => peer.handlers.onMessage({ type: 'peer-joined', peer: { role, name } }));
      return {
        send: (m: ClientSignal) => {
          if (m.type === 'leave') return this.leave(role);
          this.log.push({ from: role, data: m.data });
          const to = this.members.get(other);
          later(() => to?.handlers.onMessage({ type: 'signal', from: role, data: m.data }));
        },
        close: () => this.leave(role),
      };
    };
  }

  push(role: RoomRole, message: RoomServerMessage): void {
    const m = this.members.get(role);
    later(() => m?.handlers.onMessage(message));
  }

  private leave(role: RoomRole): void {
    if (!this.members.delete(role)) return;
    const other = this.members.get(role === 'owner' ? 'guest' : 'owner');
    later(() => other?.handlers.onMessage({ type: 'peer-left', role }));
  }
}

function later(fn: () => void): void {
  setTimeout(fn, 0);
}

interface FakeTransceiver {
  mid: string;
  direction: string;
  sender: {
    track: FakeTrack | null;
    replaceTrack(t: FakeTrack | null): Promise<void>;
    setStreams(): void;
  };
  receiver: { track: FakeTrack };
}

/** Peer connections that connect when both ends have both descriptions. */
export class FakePeerNetwork {
  readonly peers: FakePeer[] = [];
  /** Set to make every connection fail (a blocked network). */
  blocked = false;

  factory = () => {
    const peer = new FakePeer(this);
    this.peers.push(peer);
    return peer as unknown as RTCPeerConnection;
  };

  /** Called when a peer has both descriptions: pairs it with its other end. */
  settle(peer: FakePeer): void {
    const other = this.peers.find(
      (p) =>
        p !== peer &&
        !p.closed &&
        p.localDescription?.sdp === peer.remoteDescription?.sdp &&
        p.remoteDescription?.sdp === peer.localDescription?.sdp,
    );
    if (!other) return;
    for (const [a, b] of [
      [peer, other],
      [other, peer],
    ] as const) {
      a.setState(this.blocked ? 'failed' : 'connected');
      if (this.blocked) continue;
      for (const t of b.transceivers) {
        if (t.sender.track) a.ontrack?.({ track: t.sender.track, streams: [] });
      }
    }
  }
}

let nextId = 0;

export class FakePeer {
  readonly id = ++nextId;
  transceivers: FakeTransceiver[] = [];
  localDescription: { type: string; sdp: string } | null = null;
  remoteDescription: { type: string; sdp: string } | null = null;
  signalingState = 'stable';
  connectionState = 'new';
  closed = false;
  candidates: unknown[] = [];
  restarts = 0;
  onicecandidate: ((e: { candidate: { toJSON(): unknown } | null }) => void) | null = null;
  ontrack: ((e: { track: FakeTrack; streams: unknown[] }) => void) | null = null;
  onconnectionstatechange: (() => void) | null = null;

  constructor(private readonly net: FakePeerNetwork) {}

  addTransceiver(trackOrKind: FakeTrack | 'audio' | 'video', init: { direction: string }) {
    const kind = typeof trackOrKind === 'string' ? trackOrKind : trackOrKind.kind;
    const t = this.transceiver(kind, typeof trackOrKind === 'string' ? null : trackOrKind);
    t.direction = init.direction;
    return t;
  }

  getTransceivers() {
    return this.transceivers;
  }

  async createOffer() {
    return { type: 'offer', sdp: `offer-${this.id}-${this.restarts}` };
  }

  async createAnswer() {
    return { type: 'answer', sdp: `answer-${this.id}` };
  }

  async setLocalDescription(d: { type: string; sdp: string }) {
    this.localDescription = d;
    this.signalingState = d.type === 'offer' ? 'have-local-offer' : 'stable';
    const candidate = `candidate-${this.id}`;
    setTimeout(() => this.onicecandidate?.({ candidate: { toJSON: () => ({ candidate }) } }), 0);
    if (this.remoteDescription) this.net.settle(this);
  }

  async setRemoteDescription(d: { type: string; sdp: string }) {
    this.remoteDescription = d;
    this.signalingState = d.type === 'offer' ? 'have-remote-offer' : 'stable';
    if (d.type === 'offer' && this.transceivers.length === 0) {
      this.transceiver('audio', null);
      this.transceiver('video', null);
    }
    if (this.localDescription && d.type === 'answer') this.net.settle(this);
  }

  async addIceCandidate(c: unknown) {
    this.candidates.push(c);
  }

  restartIce() {
    this.restarts += 1;
  }

  close() {
    this.closed = true;
    this.connectionState = 'closed';
  }

  setState(state: string) {
    this.connectionState = state;
    this.onconnectionstatechange?.();
  }

  private transceiver(kind: 'audio' | 'video', track: FakeTrack | null): FakeTransceiver {
    const t: FakeTransceiver = {
      mid: String(this.transceivers.length),
      direction: 'recvonly',
      sender: {
        track,
        async replaceTrack(next) {
          t.sender.track = next;
        },
        setStreams() {},
      },
      receiver: { track: new FakeTrack(kind) },
    };
    this.transceivers.push(t);
    return t;
  }
}
