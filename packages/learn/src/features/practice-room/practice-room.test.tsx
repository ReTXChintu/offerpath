import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { renderLearn, type RequestMock } from '../../__tests__/harness';
import type { RequestOptions } from '../../lib/api';
import type { RealtimeHandlers } from '../../lib/live/realtime';
import type { RoomExchange, RoomReady, RoomView } from '../../lib/practice-room/api';
import { RoomCall } from '../../lib/practice-room/call';
import {
  FakePeerNetwork,
  FakeSignalServer,
  FakeStream,
  FakeTrack,
} from '../../lib/practice-room/fakes';

import { RoomDepsProvider, type RoomDeps } from './deps';
import { GUEST_NOTICE, GuestRoom } from './GuestRoom';
import { PracticeRoomList } from './PracticeRoomList';
import { PracticeRoomPage } from './PracticeRoomPage';

const READY: RoomReady = { ready: true, reasons: [], openai: true, publicUrl: true, turn: false };

function exchange(over: Partial<RoomExchange> = {}): RoomExchange {
  return {
    id: 'e1',
    order: 0,
    question: 'How does an index speed up a query?',
    answer: 'It is a B-tree, and indexes never slow anything.',
    topic: 'Indexes',
    keyPoints: ['B-tree lookup', 'write cost'],
    hintShown: true,
    score: 6,
    corrections: [
      {
        quote: 'indexes never slow anything',
        problem: 'Every index slows writes a little.',
        better: 'Indexes speed up reads but cost a little on every write.',
      },
    ],
    mistakes: [],
    covered: ['B-tree lookup'],
    missed: ['write cost'],
    feedback: 'Mention the write cost.',
    improvedAnswer: 'An index is a B-tree the database keeps sorted...',
    prepQuestionId: null,
    createdAt: '2026-12-24T10:01:00.000Z',
    answeredAt: '2026-12-24T10:02:00.000Z',
    gradedAt: '2026-12-24T10:02:10.000Z',
    ...over,
  };
}

const OPEN: RoomView = {
  id: 'r1',
  prepId: 'prep-1',
  title: 'Backend practice',
  technologies: ['PostgreSQL'],
  hintsEnabled: true,
  status: 'OPEN',
  link: { state: 'open', expiresAt: '2026-12-24T13:00:00.000Z' },
  guest: { connected: false, name: null },
  turn: false,
  iceServers: [{ urls: ['stun:stun.example.com'] }],
  exchanges: [],
  weakestTopics: [],
  createdAt: '2026-12-24T10:00:00.000Z',
  endedAt: null,
};

const ENDED: RoomView = {
  ...OPEN,
  status: 'ENDED',
  guest: { connected: false, name: 'Ravi' },
  exchanges: [exchange()],
  weakestTopics: [{ topic: 'Indexes', averageScore: 6, questions: 1 }],
  endedAt: '2026-12-24T10:30:00.000Z',
};

function route(table: Record<string, (options?: RequestOptions) => unknown>): RequestMock {
  return vi.fn(async (path: string, options?: RequestOptions) => {
    const key = `${options?.method ?? 'GET'} ${path}`;
    const handler = table[key];
    if (!handler) throw new Error(`unexpected ${key}`);
    return handler(options);
  });
}

describe('Practice room list', () => {
  it("says what's missing instead of giving a link that can't work", async () => {
    const request = route({
      'GET /practice-rooms': () => ({ rooms: [] }),
      'GET /practice-rooms/ready': () => ({
        ready: false,
        reasons: [
          'The server has no HTTPS address for the join page yet (PRACTICE_ROOM_PUBLIC_URL).',
        ],
        openai: true,
        publicUrl: false,
        turn: false,
      }),
    });
    renderLearn(<PracticeRoomList />, { request });
    expect(await screen.findByText(/PRACTICE_ROOM_PUBLIC_URL/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Open the room/ })).toBeDisabled();
  });

  it('opens a room and goes to it with its link', async () => {
    const request = route({
      'GET /practice-rooms': () => ({ rooms: [] }),
      'GET /practice-rooms/ready': () => READY,
      'POST /practice-rooms': () => ({
        room: OPEN,
        link: `https://practice.example.com/room.html#${'a'.repeat(43)}`,
      }),
    });
    const { navigator } = renderLearn(<PracticeRoomList />, { request });
    const open = await screen.findByRole('button', { name: /Open the room/ });
    await waitFor(() => expect(open).toBeEnabled());
    await userEvent.click(open);
    await waitFor(() => expect(navigator.navigate.mock.calls[0]?.[0]).toBe('/practice-room/r1'));
    expect(request).toHaveBeenCalledWith('/practice-rooms', {
      method: 'POST',
      body: { hintsEnabled: true },
    });
    expect(sessionStorage.getItem('offerpath.practiceRoom.link.r1')).toContain('room.html#');
  });
});

describe('Practice room review', () => {
  it('shows each answer with its score, corrections, stronger answer and weakest topics', async () => {
    const request = route({ 'GET /practice-rooms/r1': () => ENDED });
    renderLearn(<PracticeRoomPage roomId="r1" />, { request });
    expect(await screen.findByText('Practice room review')).toBeInTheDocument();
    expect(screen.getAllByText('6/10').length).toBeGreaterThan(0);
    expect(screen.getByText('indexes never slow anything')).toBeInTheDocument();
    for (const button of screen.getAllByRole('button', { name: 'Show a stronger answer' })) {
      await userEvent.click(button);
    }
    expect(
      screen.getByText(/Indexes speed up reads but cost a little on every write/),
    ).toBeInTheDocument();
    expect(screen.getByText(/An index is a B-tree the database keeps sorted/)).toBeInTheDocument();
    const weak = screen.getByText('Weakest topics').closest('section') ?? document.body;
    expect(within(weak as HTMLElement).getAllByText('Indexes').length).toBeGreaterThan(0);
  });

  it("adds a question to the linked prep's practice questions", async () => {
    const add = vi.fn(() => ({ prepQuestionId: 'pq1' }));
    const request = route({
      'GET /practice-rooms/r1': () => ENDED,
      'POST /practice-rooms/r1/exchanges/e1/add-to-prep': add,
    });
    renderLearn(<PracticeRoomPage roomId="r1" />, { request });
    await userEvent.click(await screen.findByRole('button', { name: /Add to prep questions/ }));
    await waitFor(() => expect(add).toHaveBeenCalled());
    expect(await screen.findByRole('button', { name: /Added to the prep/ })).toBeDisabled();
  });
});

describe('Practice room (owner, open)', () => {
  it('shows the link and says the web app over http cannot use the microphone', async () => {
    sessionStorage.setItem(
      'offerpath.practiceRoom.link.r1',
      `https://practice.example.com/room.html#${'b'.repeat(43)}`,
    );
    const request = route({ 'GET /practice-rooms/r1': () => OPEN });
    renderLearn(
      <RoomDepsProvider deps={{ canUseMedia: () => false }}>
        <PracticeRoomPage roomId="r1" />
      </RoomDepsProvider>,
      { request },
    );
    expect(await screen.findByLabelText('Join link')).toHaveTextContent('room.html#bbbb');
    expect(screen.getByText(/only allow the microphone on an HTTPS address/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Join the call/ })).toBeDisabled();
    expect(screen.getByText(/No TURN relay is set up/)).toBeInTheDocument();
  });

  it('calls the friend, transcribes both sides, shows hints, then feedback', async () => {
    sessionStorage.clear();
    const server = new FakeSignalServer();
    const net = new FakePeerNetwork();
    const sockets: Record<string, RealtimeHandlers> = {};
    const deps: Partial<RoomDeps> = {
      canUseMedia: () => true,
      getUserMedia: async () => new FakeStream([new FakeTrack('audio')]) as unknown as MediaStream,
      createPeer: net.factory,
      ownerSignal: () => server.connector('owner', 'Asha'),
      createPcmSource: () => ({ start: async () => {}, stop: async () => {} }),
      realtimeConnect: async (url, _secret, handlers) => {
        sockets[url] = handlers;
        return { send: () => {}, close: () => {} };
      },
    };
    const hints = vi.fn(() =>
      exchange({ answer: '', score: null, keyPoints: ['B-tree lookup', 'write cost'] }),
    );
    const answer = vi.fn(() => exchange());
    const request = route({
      'GET /practice-rooms/r1': () => OPEN,
      'POST /practice-rooms/r1/transcription': (o) => ({
        clientSecret: 'ek_x',
        expiresAt: '',
        model: 'gpt-transcribe',
        url: `wss://openai.test/${(o?.body as { side: string }).side}`,
      }),
      'POST /practice-rooms/r1/exchanges': () =>
        exchange({ answer: '', score: null, keyPoints: [] }),
      'POST /practice-rooms/r1/exchanges/e1/hints': hints,
      'POST /practice-rooms/r1/exchanges/e1/answer': answer,
    });
    // jsdom has no MediaStream: the call collects remote tracks in a fake.
    (globalThis as { MediaStream?: unknown }).MediaStream ??= FakeStream;

    renderLearn(
      <RoomDepsProvider deps={deps}>
        <PracticeRoomPage roomId="r1" />
      </RoomDepsProvider>,
      { request },
    );
    await userEvent.click(await screen.findByRole('button', { name: /Join the call/ }));
    expect(await screen.findByText(/Waiting for your friend/)).toBeInTheDocument();

    const guest = new RoomCall({
      role: 'guest',
      iceServers: OPEN.iceServers,
      localStream: new FakeStream([new FakeTrack('audio')]) as unknown as MediaStream,
      connectSignal: server.connector('guest', 'Ravi'),
      createPeer: net.factory,
      createStream: () => new FakeStream() as unknown as MediaStream,
    });
    await guest.start();
    expect((await screen.findAllByText('Connected')).length).toBeGreaterThan(0);
    await waitFor(() => expect(sockets['wss://openai.test/guest']).toBeDefined());
    await waitFor(() => expect(sockets['wss://openai.test/owner']).toBeDefined());

    const say = (side: string, itemId: string, transcript: string) => {
      const s = sockets[`wss://openai.test/${side}`]!;
      s.onMessage(JSON.stringify({ type: 'input_audio_buffer.committed', item_id: itemId }));
      s.onMessage(
        JSON.stringify({
          type: 'conversation.item.input_audio_transcription.completed',
          item_id: itemId,
          transcript,
        }),
      );
    };
    say('guest', 'g1', 'How does an index speed up a query?');
    sockets['wss://openai.test/owner']!.onMessage(
      JSON.stringify({ type: 'input_audio_buffer.speech_started', item_id: 'o1' }),
    );
    const points = await screen.findByLabelText('Key points');
    expect(within(points).getByText('write cost')).toBeInTheDocument();
    expect(hints).toHaveBeenCalled();

    say('owner', 'o1', 'It is a B-tree, and indexes never slow anything.');
    await userEvent.click(await screen.findByRole('button', { name: /Done answering/ }));
    expect(await screen.findByText('“indexes never slow anything”')).toBeInTheDocument();
    expect(answer).toHaveBeenCalledWith({
      method: 'POST',
      body: { answer: 'It is a B-tree, and indexes never slow anything.' },
    });
    guest.leave();
  });
});

describe('The friend’s join page', () => {
  const token = 'c'.repeat(43);

  function renderGuest(request: RequestMock, deps: Partial<RoomDeps> = {}) {
    return render(
      <RoomDepsProvider deps={{ canUseMedia: () => true, ...deps }}>
        <GuestRoom
          request={request as never}
          apiOrigin="https://practice.example.com"
          token={token}
        />
      </RoomDepsProvider>,
    );
  }

  it('says it is an AI practice room and joins only after the friend agrees', async () => {
    const join = vi.fn(() => ({
      ticket: 't1',
      guestId: 'guest-1234',
      signalPath: '/api/v1/practice-room/signal',
      iceServers: OPEN.iceServers,
      title: 'Backend practice',
      hostName: 'Asha',
    }));
    const request = route({
      'POST /practice-room-guest/room': () => ({
        title: 'Backend practice',
        hostName: 'Asha',
        state: 'open',
        occupied: false,
      }),
      'POST /practice-room-guest/join': join,
    });
    const socketSignal = vi.fn(() => async () => ({ send: () => {}, close: () => {} }));
    renderGuest(request, {
      getUserMedia: async () => new FakeStream([new FakeTrack('audio')]) as unknown as MediaStream,
      socketSignal,
      createPeer: new FakePeerNetwork().factory,
    });
    expect(await screen.findByText(GUEST_NOTICE)).toBeInTheDocument();
    expect(GUEST_NOTICE).toBe(
      'This is an Offerpath practice room. Your voice is transcribed by AI to help your friend practise.',
    );
    const joinButton = screen.getByRole('button', { name: 'Join' });
    expect(joinButton).toBeDisabled();
    await userEvent.type(screen.getByPlaceholderText('Your first name'), 'Ravi');
    expect(joinButton).toBeDisabled();
    await userEvent.click(screen.getByRole('checkbox', { name: 'I understand' }));
    expect(joinButton).toBeEnabled();
    await userEvent.click(joinButton);
    await waitFor(() => expect(join).toHaveBeenCalled());
    const body = (join.mock.calls[0] as unknown as [RequestOptions])[0].body as Record<
      string,
      unknown
    >;
    expect(body).toMatchObject({ token, name: 'Ravi', consent: true });
    expect(socketSignal).toHaveBeenCalledWith(
      'wss://practice.example.com/api/v1/practice-room/signal?ticket=t1',
    );
    // No hints or feedback on the friend's side.
    expect(screen.queryByText(/Key points/)).not.toBeInTheDocument();
  });

  it('says when the link has expired', async () => {
    const request = route({
      'POST /practice-room-guest/room': () => ({
        title: 'Backend practice',
        hostName: 'Asha',
        state: 'expired',
        occupied: false,
      }),
    });
    renderGuest(request);
    expect(await screen.findByText('This link has expired')).toBeInTheDocument();
    expect(screen.getByText(/Ask Asha for a new link/)).toBeInTheDocument();
  });
});
