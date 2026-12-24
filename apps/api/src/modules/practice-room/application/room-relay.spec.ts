import {
  MailboxTransport,
  RoomFullError,
  RoomRelay,
  TICKET_TTL_MS,
  type RoomServerMessage,
  type RoomTransport,
} from './room-relay.js';

class FakeTransport implements RoomTransport {
  readonly received: RoomServerMessage[] = [];
  closed: string | null = null;
  send(message: RoomServerMessage): void {
    this.received.push(message);
  }
  close(reason: string): void {
    this.closed = reason;
  }
  types(): string[] {
    return this.received.map((m) => m.type);
  }
}

const owner = { role: 'owner' as const, participantId: 'owner', name: 'Asha' };
const guest = { role: 'guest' as const, participantId: 'guest-1234', name: 'Ravi' };

describe('the room relay', () => {
  it('welcomes each side and tells the other one who joined', () => {
    const relay = new RoomRelay();
    const o = new FakeTransport();
    const g = new FakeTransport();
    relay.attach('r1', owner, o);
    expect(o.received[0]).toEqual({ type: 'welcome', role: 'owner', peer: null });
    relay.attach('r1', guest, g);
    expect(g.received[0]).toEqual({
      type: 'welcome',
      role: 'guest',
      peer: { role: 'owner', name: 'Asha' },
    });
    expect(o.received[1]).toEqual({ type: 'peer-joined', peer: { role: 'guest', name: 'Ravi' } });
    expect(relay.isGuestConnected('r1')).toBe(true);
  });

  it('passes an offer, an answer and ICE candidates through untouched', () => {
    const relay = new RoomRelay();
    const o = new FakeTransport();
    const g = new FakeTransport();
    relay.attach('r1', owner, o);
    relay.attach('r1', guest, g);
    const offer = { description: { type: 'offer', sdp: 'v=0 offer' } };
    relay.receive('r1', o, JSON.stringify({ type: 'signal', data: offer }));
    expect(g.received.at(-1)).toEqual({ type: 'signal', from: 'owner', data: offer });
    const answer = { description: { type: 'answer', sdp: 'v=0 answer' } };
    relay.receive('r1', g, JSON.stringify({ type: 'signal', data: answer }));
    expect(o.received.at(-1)).toEqual({ type: 'signal', from: 'guest', data: answer });
    const candidate = { candidate: { candidate: 'candidate:1 1 udp 1 1.2.3.4 5 typ host' } };
    relay.receive('r1', g, JSON.stringify({ type: 'signal', data: candidate }));
    expect(o.received.at(-1)).toEqual({ type: 'signal', from: 'guest', data: candidate });
  });

  it('ignores junk, oversized messages and strangers', () => {
    const relay = new RoomRelay();
    const o = new FakeTransport();
    const g = new FakeTransport();
    relay.attach('r1', owner, o);
    relay.attach('r1', guest, g);
    const before = g.received.length;
    relay.receive('r1', o, 'not json');
    relay.receive('r1', o, JSON.stringify({ type: 'signal', data: 'x'.repeat(70_000) }));
    relay.receive('r1', new FakeTransport(), JSON.stringify({ type: 'signal', data: {} }));
    expect(g.received.length).toBe(before);
  });

  it('lets one guest in at a time, but the same guest may come back', () => {
    const relay = new RoomRelay();
    relay.attach('r1', owner, new FakeTransport());
    const first = new FakeTransport();
    relay.attach('r1', guest, first);
    expect(() =>
      relay.attach('r1', { ...guest, participantId: 'someone-else' }, new FakeTransport()),
    ).toThrow(RoomFullError);
    const again = new FakeTransport();
    relay.attach('r1', guest, again);
    expect(first.closed).toBe('replaced');
    expect(relay.isGuestConnected('r1')).toBe(true);
  });

  it('tells the owner when the guest leaves, and live hints stop', () => {
    const relay = new RoomRelay();
    const o = new FakeTransport();
    const g = new FakeTransport();
    relay.attach('r1', owner, o);
    relay.attach('r1', guest, g);
    relay.receive('r1', g, JSON.stringify({ type: 'leave' }));
    expect(o.received.at(-1)).toEqual({ type: 'peer-left', role: 'guest' });
    expect(g.closed).toBe('left');
    expect(relay.isGuestConnected('r1')).toBe(false);
  });

  it('ends the room for both sides', () => {
    const relay = new RoomRelay();
    const o = new FakeTransport();
    const g = new FakeTransport();
    relay.attach('r1', owner, o);
    relay.attach('r1', guest, g);
    relay.endRoom('r1');
    expect(o.types().at(-1)).toBe('ended');
    expect(g.types().at(-1)).toBe('ended');
    expect(o.closed).toBe('ended');
    expect(relay.presence('r1')).toEqual({ owner: false, guest: null });
  });

  it('opens a connection with a ticket once, within a minute', () => {
    let now = 1_000;
    const relay = new RoomRelay(() => now);
    const ticket = relay.issueTicket({ roomId: 'r1', ...guest });
    expect(relay.redeemTicket(ticket)?.participantId).toBe('guest-1234');
    expect(relay.redeemTicket(ticket)).toBeNull();
    const late = relay.issueTicket({ roomId: 'r1', ...guest });
    now += TICKET_TTL_MS + 1;
    expect(relay.redeemTicket(late)).toBeNull();
    expect(relay.redeemTicket(null)).toBeNull();
    expect(relay.redeemTicket('made-up')).toBeNull();
  });
});

describe('the polling owner (desktop)', () => {
  it('gets the welcome and signals from its mailbox, each once', async () => {
    const relay = new RoomRelay();
    const mailbox = new MailboxTransport('conn-12345678');
    const g = new FakeTransport();
    relay.attach('r1', owner, mailbox);
    relay.attach('r1', guest, g);
    const first = await mailbox.poll(0, 0);
    expect(first.messages.map((m) => m.type)).toEqual(['welcome', 'peer-joined']);
    relay.receive('r1', g, JSON.stringify({ type: 'signal', data: { n: 1 } }));
    const second = await mailbox.poll(first.cursor, 0);
    expect(second.messages).toEqual([{ type: 'signal', from: 'guest', data: { n: 1 } }]);
    const third = await mailbox.poll(second.cursor, 0);
    expect(third.messages).toEqual([]);
  });

  it('waits for the next message (a long poll)', async () => {
    const mailbox = new MailboxTransport('conn-12345678');
    const waiting = mailbox.poll(0, 5_000);
    mailbox.send({ type: 'peer-left', role: 'guest' });
    await expect(waiting).resolves.toMatchObject({
      messages: [{ type: 'peer-left', role: 'guest' }],
      cursor: 1,
    });
  });

  it('starts over when the cursor is from an older mailbox', async () => {
    const mailbox = new MailboxTransport('conn-12345678');
    mailbox.send({ type: 'ended' });
    expect((await mailbox.poll(40, 0)).messages).toEqual([{ type: 'ended' }]);
  });
});
