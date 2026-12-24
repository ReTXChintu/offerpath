import type { IceServer, RoomRole, RoomServerMessage } from './api';
import { SIGNAL_CLOSE, type SignalChannel, type SignalConnector } from './signal';

/**
 * One side of a practice-room call (`docs/practice-room.md`): WebRTC peer to
 * peer, audio always, video optional. The owner makes the offer whenever
 * the friend arrives (or comes back); the friend answers. Both sides add an
 * audio and a video transceiver up front, so turning the camera on or off
 * is `replaceTrack`, never a new negotiation.
 *
 * Signals are `{ description }` or `{ candidate }`, relayed untouched by the
 * API. The peer connection is made by an injected factory, so the whole flow
 * runs in tests with fakes.
 */

export type CallState =
  /** Reaching the Offerpath server. */
  | 'joining'
  /** In the room; the other side isn't. */
  | 'waiting'
  /** Both in the room; the call is being set up. */
  | 'connecting'
  | 'connected'
  /** The networks couldn't connect directly (and no TURN relay got through). */
  | 'failed'
  /** The room ended, or this side left. */
  | 'ended'
  /** This room was opened again elsewhere (another tab or device). */
  | 'replaced'
  /** Another friend is already in the room. */
  | 'full'
  /** The server can't be reached; trying again. */
  | 'reconnecting';

export type PeerFactory = (config: RTCConfiguration) => RTCPeerConnection;

export interface RoomCallOptions {
  role: RoomRole;
  iceServers: IceServer[];
  /** The microphone (and the camera when it's on). */
  localStream: MediaStream;
  /** Opens a signalling channel; called again to reconnect. */
  connectSignal: SignalConnector;
  createPeer?: PeerFactory;
  /** Builds the stream remote tracks are collected in. */
  createStream?: () => MediaStream;
  /** How long setting up a call may take before it counts as failed. */
  connectTimeoutMs?: number;
  /** Waits between reconnecting to the server. */
  reconnectDelayMs?: number;
}

export interface CallSnapshot {
  state: CallState;
  peerName: string | null;
  remoteStream: MediaStream | null;
  /** The remote side is sending video. */
  remoteVideo: boolean;
  error: string | null;
}

type Signal = { description?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit };

export const CALL_FAILED_MESSAGE =
  "The call couldn't connect. Some networks (offices, mobile data, strict routers) block direct calls between two browsers.";
export const CALL_FAILED_NO_TURN = `${CALL_FAILED_MESSAGE} This server has no TURN relay set up to get around that; try another network, such as a phone hotspot.`;

export class RoomCall {
  private signal: SignalChannel | null = null;
  private pc: RTCPeerConnection | null = null;
  private pendingCandidates: RTCIceCandidateInit[] = [];
  private listeners = new Set<(s: CallSnapshot) => void>();
  private snapshot: CallSnapshot = {
    state: 'joining',
    peerName: null,
    remoteStream: null,
    remoteVideo: false,
    error: null,
  };
  private stopped = false;
  private restartedIce = false;
  private connectTimer: ReturnType<typeof setTimeout> | null = null;
  private videoTrack: MediaStreamTrack | null = null;
  private videoTransceiver: RTCRtpTransceiver | null = null;

  constructor(private readonly options: RoomCallOptions) {
    this.videoTrack = options.localStream.getVideoTracks()[0] ?? null;
  }

  get state(): CallSnapshot {
    return this.snapshot;
  }

  subscribe(listener: (s: CallSnapshot) => void): () => void {
    this.listeners.add(listener);
    listener(this.snapshot);
    return () => this.listeners.delete(listener);
  }

  async start(): Promise<void> {
    await this.connect();
  }

  /** Leaves the call (the room stays open for the owner). */
  leave(): void {
    if (this.stopped) return;
    this.stopped = true;
    this.signal?.send({ type: 'leave' });
    this.signal?.close();
    this.signal = null;
    this.closePeer();
    this.update({ state: 'ended' });
  }

  setMuted(muted: boolean): void {
    for (const track of this.options.localStream.getAudioTracks()) track.enabled = !muted;
  }

  /** The camera on (a track) or off (null), with no new negotiation. */
  async setVideo(track: MediaStreamTrack | null): Promise<void> {
    this.videoTrack = track;
    const sender = this.videoSender();
    if (sender) await sender.replaceTrack(track);
  }

  // -- Signalling -----------------------------------------------------------------

  private async connect(attempt = 0): Promise<void> {
    if (this.stopped) return;
    try {
      this.signal = await this.options.connectSignal({
        onMessage: (m) => void this.onMessage(m),
        onClose: (info) => this.onSignalClose(info),
      });
    } catch (error) {
      if (this.stopped) return;
      if (attempt >= 4) {
        this.update({
          state: 'reconnecting',
          error: error instanceof Error ? error.message : 'Could not reach the room.',
        });
      } else {
        this.update({ state: attempt === 0 ? 'joining' : 'reconnecting' });
      }
      await this.wait(Math.min(10_000, (this.options.reconnectDelayMs ?? 1_000) * (attempt + 1)));
      return this.connect(attempt + 1);
    }
  }

  private onSignalClose(info: { code: number; reason: string }): void {
    this.signal = null;
    if (this.stopped) return;
    if (info.code === SIGNAL_CLOSE.ended) return this.finish('ended');
    if (info.code === SIGNAL_CLOSE.replaced) return this.finish('replaced');
    if (info.code === SIGNAL_CLOSE.full) return this.finish('full');
    // The call itself may well carry on peer to peer; only signalling dropped.
    if (this.snapshot.state !== 'connected') this.update({ state: 'reconnecting' });
    void this.wait(this.options.reconnectDelayMs ?? 1_000).then(() => this.connect(1));
  }

  private finish(state: 'ended' | 'replaced' | 'full'): void {
    this.stopped = true;
    this.signal?.close();
    this.signal = null;
    this.closePeer();
    this.update({ state, remoteStream: null, remoteVideo: false });
  }

  private async onMessage(message: RoomServerMessage): Promise<void> {
    switch (message.type) {
      case 'welcome':
        if (message.peer) {
          this.update({ peerName: message.peer.name });
          await this.peerArrived();
        } else if (this.snapshot.state !== 'connected') {
          this.update({ state: 'waiting' });
        }
        return;
      case 'peer-joined':
        this.update({ peerName: message.peer.name });
        await this.peerArrived();
        return;
      case 'peer-left':
        this.closePeer();
        this.update({ state: 'waiting', remoteStream: null, remoteVideo: false, error: null });
        return;
      case 'signal':
        await this.onSignal(message.data as Signal);
        return;
      case 'ended':
        return this.finish('ended');
      case 'replaced':
        return this.finish('replaced');
    }
  }

  /** The other side is in the room: the owner calls; the friend waits for the offer. */
  private async peerArrived(): Promise<void> {
    this.update({ state: 'connecting', error: null });
    if (this.options.role !== 'owner') {
      // The owner (re)joined and will make a new connection: drop the old one.
      this.closePeer();
      return;
    }
    this.restartedIce = false;
    const pc = this.newPeer();
    const audio = this.options.localStream.getAudioTracks()[0];
    pc.addTransceiver(audio ?? 'audio', {
      direction: 'sendrecv',
      streams: [this.options.localStream],
    });
    this.videoTransceiver = pc.addTransceiver(this.videoTrack ?? 'video', {
      direction: 'sendrecv',
      streams: [this.options.localStream],
    });
    await this.sendOffer(pc);
  }

  private async sendOffer(pc: RTCPeerConnection, iceRestart = false): Promise<void> {
    const offer = await pc.createOffer(iceRestart ? { iceRestart: true } : undefined);
    if (pc !== this.pc) return;
    await pc.setLocalDescription(offer);
    this.send({ description: pc.localDescription ?? offer });
  }

  private async onSignal(signal: Signal): Promise<void> {
    if (signal.description) {
      const { description } = signal;
      if (description.type === 'offer') {
        if (this.options.role !== 'guest') return;
        // The first offer makes the connection; a later one on it is an
        // ICE restart. A reconnected owner is announced first (peer-joined),
        // which drops the old connection.
        const pc = this.pc ?? this.newPeer();
        await pc.setRemoteDescription(description);
        await this.attachLocalTracks(pc);
        await this.flushCandidates(pc);
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        this.send({ description: pc.localDescription ?? answer });
        return;
      }
      if (description.type === 'answer' && this.pc && this.options.role === 'owner') {
        if (this.pc.signalingState !== 'have-local-offer') return;
        await this.pc.setRemoteDescription(description);
        await this.flushCandidates(this.pc);
      }
      return;
    }
    if (signal.candidate) {
      const pc = this.pc;
      if (!pc || !pc.remoteDescription) {
        this.pendingCandidates.push(signal.candidate);
        return;
      }
      try {
        await pc.addIceCandidate(signal.candidate);
      } catch {
        // A candidate for an older negotiation: harmless.
      }
    }
  }

  private async attachLocalTracks(pc: RTCPeerConnection): Promise<void> {
    const audio = this.options.localStream.getAudioTracks()[0] ?? null;
    for (const t of pc.getTransceivers()) {
      const kind = t.receiver.track?.kind;
      if (kind !== 'audio' && kind !== 'video') continue;
      t.direction = 'sendrecv';
      if (kind === 'video') this.videoTransceiver = t;
      t.sender.setStreams?.(this.options.localStream);
      await t.sender.replaceTrack(kind === 'audio' ? audio : this.videoTrack);
    }
  }

  private async flushCandidates(pc: RTCPeerConnection): Promise<void> {
    const queued = this.pendingCandidates;
    this.pendingCandidates = [];
    for (const c of queued) {
      try {
        await pc.addIceCandidate(c);
      } catch {
        // See onSignal.
      }
    }
  }

  private send(signal: Signal): void {
    this.signal?.send({ type: 'signal', data: signal });
  }

  // -- The peer connection ---------------------------------------------------------------

  private newPeer(): RTCPeerConnection {
    this.closePeer();
    const create = this.options.createPeer ?? ((config) => new RTCPeerConnection(config));
    const pc = create({ iceServers: this.options.iceServers });
    this.pc = pc;
    this.pendingCandidates = [];
    const remote = (this.options.createStream ?? (() => new MediaStream()))();
    this.update({ remoteStream: remote, remoteVideo: false });

    pc.onicecandidate = (event) => {
      if (pc !== this.pc || !event.candidate) return;
      this.send({ candidate: event.candidate.toJSON() });
    };
    pc.ontrack = (event) => {
      if (pc !== this.pc) return;
      if (!remote.getTracks().includes(event.track)) remote.addTrack(event.track);
      const refresh = () => this.update({ remoteVideo: this.hasLiveVideo(remote) });
      event.track.onunmute = refresh;
      event.track.onmute = refresh;
      event.track.onended = refresh;
      this.update({ remoteStream: remote, remoteVideo: this.hasLiveVideo(remote) });
    };
    pc.onconnectionstatechange = () => {
      if (pc !== this.pc) return;
      this.onConnectionState(pc);
    };
    this.armTimeout(pc);
    return pc;
  }

  private hasLiveVideo(stream: MediaStream): boolean {
    return stream.getVideoTracks().some((t) => t.readyState === 'live' && !t.muted);
  }

  private onConnectionState(pc: RTCPeerConnection): void {
    switch (pc.connectionState) {
      case 'connected':
        this.clearTimeout();
        this.update({ state: 'connected', error: null });
        return;
      case 'disconnected':
        // Often recovers by itself (a Wi-Fi hiccup).
        this.update({ state: 'connecting' });
        return;
      case 'failed':
        if (this.options.role === 'owner' && !this.restartedIce) {
          this.restartedIce = true;
          this.update({ state: 'connecting' });
          pc.restartIce?.();
          void this.sendOffer(pc, true);
          this.armTimeout(pc);
          return;
        }
        this.fail();
        return;
      default:
        return;
    }
  }

  private fail(): void {
    this.clearTimeout();
    const turn = this.options.iceServers.some((s) => s.urls.some((u) => /^turns?:/.test(u)));
    this.update({ state: 'failed', error: turn ? CALL_FAILED_MESSAGE : CALL_FAILED_NO_TURN });
  }

  private armTimeout(pc: RTCPeerConnection): void {
    this.clearTimeout();
    this.connectTimer = setTimeout(() => {
      if (pc === this.pc && pc.connectionState !== 'connected') this.fail();
    }, this.options.connectTimeoutMs ?? 25_000);
  }

  private clearTimeout(): void {
    if (this.connectTimer) clearTimeout(this.connectTimer);
    this.connectTimer = null;
  }

  private closePeer(): void {
    this.clearTimeout();
    const pc = this.pc;
    this.pc = null;
    this.videoTransceiver = null;
    if (!pc) return;
    pc.onicecandidate = null;
    pc.ontrack = null;
    pc.onconnectionstatechange = null;
    pc.close();
  }

  private videoSender(): RTCRtpSender | null {
    return this.pc ? (this.videoTransceiver?.sender ?? null) : null;
  }

  private update(patch: Partial<CallSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...patch };
    for (const l of this.listeners) l(this.snapshot);
  }

  private wait(ms: number): Promise<void> {
    return new Promise((r) => setTimeout(r, ms));
  }
}
