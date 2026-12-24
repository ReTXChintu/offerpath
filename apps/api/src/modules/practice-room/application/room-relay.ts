import { randomBytes } from 'node:crypto';

/**
 * The practice room's signalling relay (docs/practice-room.md): who is in
 * which room, and passing WebRTC offers, answers and ICE candidates between
 * the owner and the guest. It never looks inside a signal. In memory, like
 * the device hub: the API is one process.
 *
 * Each side reaches it through a `RoomTransport`: a WebSocket (the guest
 * page, the web app) or a mailbox the owner polls over HTTP (the desktop,
 * whose webview reaches the API only through its Rust side).
 *
 * Kept free of Nest and `ws` so the whole flow runs in tests with fakes.
 */

export type RoomRole = 'owner' | 'guest';

export interface RoomPeerInfo {
  role: RoomRole;
  name: string;
}

/** What the server sends a participant. */
export type RoomServerMessage =
  | { type: 'welcome'; role: RoomRole; peer: RoomPeerInfo | null }
  | { type: 'peer-joined'; peer: RoomPeerInfo }
  | { type: 'peer-left'; role: RoomRole }
  | { type: 'signal'; from: RoomRole; data: unknown }
  | { type: 'ended' }
  | { type: 'replaced' };

/** What a participant sends the server. */
export type RoomClientMessage = { type: 'signal'; data: unknown } | { type: 'leave' };

export interface RoomTransport {
  send(message: RoomServerMessage): void;
  /** Closes it from the server's side; no more messages. */
  close(reason: 'ended' | 'replaced' | 'left' | 'full'): void;
}

export interface RoomTicket {
  roomId: string;
  role: RoomRole;
  /** The guest's own id (kept in their browser), or 'owner'. */
  participantId: string;
  name: string;
  expiresAt: number;
}

interface Participant {
  role: RoomRole;
  participantId: string;
  name: string;
  transport: RoomTransport;
}

interface RoomState {
  owner: Participant | null;
  guest: Participant | null;
}

/** A ticket opens one signalling connection within a minute. */
export const TICKET_TTL_MS = 60_000;
/** A signal is SDP or one ICE candidate: a few KB. */
export const MAX_SIGNAL_BYTES = 64 * 1024;

export class RoomFullError extends Error {
  constructor() {
    super('Someone else is already in this room. Only one friend can join at a time.');
    this.name = 'RoomFullError';
  }
}

export class RoomRelay {
  private readonly rooms = new Map<string, RoomState>();
  private readonly tickets = new Map<string, RoomTicket>();

  constructor(private readonly now: () => number = Date.now) {}

  // -- Tickets ----------------------------------------------------------------

  /** A one-time, short-lived ticket for opening the signalling socket. */
  issueTicket(ticket: Omit<RoomTicket, 'expiresAt'>): string {
    this.sweepTickets();
    const value = randomBytes(24).toString('base64url');
    this.tickets.set(value, { ...ticket, expiresAt: this.now() + TICKET_TTL_MS });
    return value;
  }

  /** The ticket's grant, once; null when unknown, used or expired. */
  redeemTicket(value: string | null | undefined): RoomTicket | null {
    if (!value) return null;
    const ticket = this.tickets.get(value);
    if (!ticket) return null;
    this.tickets.delete(value);
    return ticket.expiresAt > this.now() ? ticket : null;
  }

  private sweepTickets(): void {
    const now = this.now();
    for (const [value, t] of this.tickets) if (t.expiresAt <= now) this.tickets.delete(value);
  }

  // -- Presence ---------------------------------------------------------------

  /**
   * Puts a participant in the room. The same owner (or the same guest,
   * reconnecting) replaces their older connection. A different guest while
   * one is connected is refused: one guest at a time.
   */
  attach(roomId: string, who: Omit<Participant, 'transport'>, transport: RoomTransport): void {
    const room = this.roomFor(roomId);
    const slot = who.role === 'owner' ? 'owner' : 'guest';
    const current = room[slot];
    if (
      slot === 'guest' &&
      current &&
      current.participantId !== who.participantId &&
      current.transport !== transport
    ) {
      throw new RoomFullError();
    }
    const participant: Participant = { ...who, transport };
    room[slot] = participant;
    if (current && current.transport !== transport) {
      current.transport.send({ type: 'replaced' });
      current.transport.close('replaced');
    }
    const other = slot === 'owner' ? room.guest : room.owner;
    transport.send({
      type: 'welcome',
      role: who.role,
      peer: other ? { role: other.role, name: other.name } : null,
    });
    // A reconnect is a new peer too: the other side starts the call again.
    other?.transport.send({ type: 'peer-joined', peer: { role: who.role, name: who.name } });
  }

  /** Takes a participant out (their connection closed or they left). */
  detach(roomId: string, transport: RoomTransport): void {
    const room = this.rooms.get(roomId);
    if (!room) return;
    for (const slot of ['owner', 'guest'] as const) {
      const p = room[slot];
      if (p?.transport !== transport) continue;
      room[slot] = null;
      const other = slot === 'owner' ? room.guest : room.owner;
      other?.transport.send({ type: 'peer-left', role: p.role });
    }
    if (!room.owner && !room.guest) this.rooms.delete(roomId);
  }

  /** A message from a participant: a signal goes to the other side as it is. */
  receive(roomId: string, transport: RoomTransport, raw: string): void {
    if (raw.length > MAX_SIGNAL_BYTES) return;
    let message: RoomClientMessage;
    try {
      message = JSON.parse(raw) as RoomClientMessage;
    } catch {
      return;
    }
    const room = this.rooms.get(roomId);
    if (!room) return;
    const from = room.owner?.transport === transport ? room.owner : null;
    const sender = from ?? (room.guest?.transport === transport ? room.guest : null);
    if (!sender) return;
    if (message?.type === 'leave') {
      this.detach(roomId, transport);
      transport.close('left');
      return;
    }
    if (message?.type !== 'signal') return;
    const other = sender.role === 'owner' ? room.guest : room.owner;
    other?.transport.send({ type: 'signal', from: sender.role, data: message.data });
  }

  /** The room ended: both sides hear it, and both connections close. */
  endRoom(roomId: string): void {
    const room = this.rooms.get(roomId);
    if (!room) return;
    this.rooms.delete(roomId);
    for (const p of [room.owner, room.guest]) {
      if (!p) continue;
      p.transport.send({ type: 'ended' });
      p.transport.close('ended');
    }
  }

  /** Who is connected; live hints need a guest here. */
  presence(roomId: string): { owner: boolean; guest: RoomPeerInfo | null } {
    const room = this.rooms.get(roomId);
    return {
      owner: !!room?.owner,
      guest: room?.guest ? { role: 'guest', name: room.guest.name } : null,
    };
  }

  isGuestConnected(roomId: string): boolean {
    return !!this.rooms.get(roomId)?.guest;
  }

  /** The guest connected now, if any (their id, to let the same guest reconnect). */
  guestId(roomId: string): string | null {
    return this.rooms.get(roomId)?.guest?.participantId ?? null;
  }

  ownerTransport(roomId: string): RoomTransport | null {
    return this.rooms.get(roomId)?.owner?.transport ?? null;
  }

  private roomFor(roomId: string): RoomState {
    let room = this.rooms.get(roomId);
    if (!room) {
      room = { owner: null, guest: null };
      this.rooms.set(roomId, room);
    }
    return room;
  }
}

/**
 * The owner's transport when they poll over HTTP: messages wait in a
 * mailbox, numbered, until the next poll picks them up. A poll waits up to
 * `waitMs` for the first new message (a long poll).
 */
export class MailboxTransport implements RoomTransport {
  private readonly messages: { seq: number; message: RoomServerMessage }[] = [];
  private seq = 0;
  private waiters: (() => void)[] = [];
  closed = false;
  lastPollAt: number;

  constructor(
    readonly connectionId: string,
    private readonly now: () => number = Date.now,
  ) {
    this.lastPollAt = now();
  }

  send(message: RoomServerMessage): void {
    if (this.closed) return;
    this.seq += 1;
    this.messages.push({ seq: this.seq, message });
    // The owner reads each message once; a long call never grows this much.
    if (this.messages.length > 500) this.messages.splice(0, this.messages.length - 500);
    this.wake();
  }

  close(): void {
    this.closed = true;
    this.wake();
  }

  async poll(
    after: number,
    waitMs: number,
  ): Promise<{ messages: RoomServerMessage[]; cursor: number; closed: boolean }> {
    this.lastPollAt = this.now();
    // A cursor from an older mailbox (the server restarted): start over.
    if (after > this.seq) after = 0;
    const ready = () => this.messages.some((m) => m.seq > after) || this.closed;
    if (!ready() && waitMs > 0) {
      await new Promise<void>((resolve) => {
        const timer = setTimeout(done, waitMs);
        function done() {
          clearTimeout(timer);
          resolve();
        }
        this.waiters.push(done);
      });
    }
    this.lastPollAt = this.now();
    const fresh = this.messages.filter((m) => m.seq > after);
    // What was read is acknowledged by the next poll's `after`: drop it then.
    const keep = this.messages.filter((m) => m.seq > after);
    this.messages.length = 0;
    this.messages.push(...keep);
    return {
      messages: fresh.map((m) => m.message),
      cursor: fresh.length > 0 ? fresh[fresh.length - 1]!.seq : Math.max(after, 0),
      closed: this.closed,
    };
  }

  private wake(): void {
    const waiters = this.waiters;
    this.waiters = [];
    for (const w of waiters) w();
  }
}
