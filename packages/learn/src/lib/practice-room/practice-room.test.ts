import { afterEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '../api';

import { tokenFromHash, type RoomApi, type RoomExchange } from './api';
import { CALL_FAILED_NO_TURN, RoomCall, type CallSnapshot } from './call';
import { FakePeerNetwork, FakeSignalServer, FakeStream, FakeTrack } from './fakes';
import { RoomSession } from './session';
import { pollingSignal, signalSocketUrl } from './signal';
import { SideTranscriber } from './transcriber';
import { TurnPairer, isBackchannel } from './turns';

const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));

async function until(check: () => boolean, ms = 2_000): Promise<void> {
  const start = Date.now();
  while (!check()) {
    if (Date.now() - start > ms) throw new Error('timed out');
    await tick(5);
  }
}

afterEach(() => {
  vi.useRealTimers();
});

describe('turn pairing', () => {
  it("pairs the friend's question with the user's answer", () => {
    const p = new TurnPairer();
    expect(p.segment('guest', 'What is a closure')).toEqual([
      { type: 'question-started', id: 'q1' },
      { type: 'question-updated', id: 'q1', text: 'What is a closure' },
    ]);
    expect(p.segment('guest', 'in JavaScript?')).toEqual([
      { type: 'question-updated', id: 'q1', text: 'What is a closure in JavaScript?' },
    ]);
    expect(p.speechStarted('owner')).toEqual([
      { type: 'question-ended', id: 'q1', text: 'What is a closure in JavaScript?' },
    ]);
    expect(p.segment('owner', 'A function that')).toEqual([
      { type: 'answer-updated', id: 'q1', text: 'A function that' },
    ]);
    p.segment('owner', 'keeps its scope.');
    expect(p.segment('guest', 'Good. Now, what is hoisting?')).toEqual([
      { type: 'answer-ended', id: 'q1', text: 'A function that keeps its scope.' },
      { type: 'question-started', id: 'q2' },
      { type: 'question-updated', id: 'q2', text: 'Good. Now, what is hoisting?' },
    ]);
  });

  it('ends a question after a pause even before the user speaks', () => {
    const p = new TurnPairer();
    p.segment('guest', 'Tell me about yourself.');
    expect(p.endQuestion()).toEqual([
      { type: 'question-ended', id: 'q1', text: 'Tell me about yourself.' },
    ]);
    expect(p.endQuestion()).toEqual([]);
    expect(p.segment('owner', 'I am a developer.')).toEqual([
      { type: 'answer-updated', id: 'q1', text: 'I am a developer.' },
    ]);
  });

  it("ignores the friend's 'okay' while the user answers", () => {
    const p = new TurnPairer();
    p.segment('guest', 'Why React?');
    p.segment('owner', 'Because of components');
    expect(p.segment('guest', 'Mm-hmm, okay.')).toEqual([]);
    expect(p.segment('owner', 'and hooks.')).toEqual([
      { type: 'answer-updated', id: 'q1', text: 'Because of components and hooks.' },
    ]);
    expect(isBackchannel('Right, got it')).toBe(true);
    expect(isBackchannel('Why?')).toBe(false);
  });

  it('ignores the user talking before any question', () => {
    const p = new TurnPairer();
    expect(p.segment('owner', 'Hi, can you hear me?')).toEqual([]);
    expect(p.phase).toBe('idle');
  });

  it('closes the open answer when the call ends or "Done answering" is pressed', () => {
    const p = new TurnPairer();
    p.segment('guest', 'What is SQL?');
    p.segment('owner', 'A query language.');
    expect(p.finishAnswer()).toEqual([
      { type: 'answer-ended', id: 'q1', text: 'A query language.' },
    ]);
    p.segment('guest', 'Last one: what is REST?');
    expect(p.finish()).toEqual([
      { type: 'question-ended', id: 'q2', text: 'Last one: what is REST?' },
    ]);
  });
});

describe('the transcriber', () => {
  it('hands on segments in the order they were committed', () => {
    const segments: string[] = [];
    const t = new SideTranscriber({
      getPass: vi.fn(),
      connect: vi.fn(),
      source: { start: vi.fn(), stop: vi.fn() },
      handlers: {
        onSpeechStarted: vi.fn(),
        onPartial: vi.fn(),
        onSegment: (s) => segments.push(s),
        onError: vi.fn(),
      },
    });
    const ev = (o: Record<string, unknown>) => t.onEvent(JSON.stringify(o));
    ev({ type: 'input_audio_buffer.committed', item_id: 'a' });
    ev({ type: 'input_audio_buffer.committed', item_id: 'b' });
    ev({
      type: 'conversation.item.input_audio_transcription.completed',
      item_id: 'b',
      transcript: 'second',
    });
    expect(segments).toEqual([]);
    ev({
      type: 'conversation.item.input_audio_transcription.completed',
      item_id: 'a',
      transcript: 'first',
    });
    expect(segments).toEqual(['first', 'second']);
  });

  it('connects with the pass the API minted and streams audio up', async () => {
    const sent: string[] = [];
    let feed: ((pcm: Uint8Array) => void) | null = null;
    const connect = vi.fn(async () => ({ send: (d: string) => sent.push(d), close: vi.fn() }));
    const t = new SideTranscriber({
      getPass: async () => ({
        clientSecret: 'ek_1',
        expiresAt: '',
        model: 'gpt-transcribe',
        url: 'wss://api.openai.com/v1/realtime?intent=transcription',
      }),
      connect,
      source: {
        start: async (cb) => {
          feed = cb;
        },
        stop: vi.fn(async () => {}),
      },
      handlers: {
        onSpeechStarted: vi.fn(),
        onPartial: vi.fn(),
        onSegment: vi.fn(),
        onError: vi.fn(),
      },
    });
    await t.start();
    expect(connect).toHaveBeenCalledWith(
      'wss://api.openai.com/v1/realtime?intent=transcription',
      'ek_1',
      expect.anything(),
    );
    feed!(new Uint8Array([1, 0]));
    expect(JSON.parse(sent[0]!)).toEqual({ type: 'input_audio_buffer.append', audio: 'AQA=' });
  });
});

function exchange(over: Partial<RoomExchange>): RoomExchange {
  return {
    id: 'e1',
    order: 0,
    question: '',
    answer: '',
    topic: '',
    keyPoints: [],
    hintShown: false,
    score: null,
    corrections: [],
    mistakes: [],
    covered: [],
    missed: [],
    feedback: null,
    improvedAnswer: null,
    prepQuestionId: null,
    createdAt: '',
    answeredAt: null,
    gradedAt: null,
    ...over,
  };
}

function fakeApi(overrides: Partial<RoomApi> = {}) {
  return {
    addQuestion: vi.fn(async (_id: string, question: string) => exchange({ id: 'e1', question })),
    hints: vi.fn(async () =>
      exchange({ id: 'e1', topic: 'Closures', keyPoints: ['keeps its scope'], hintShown: true }),
    ),
    answer: vi.fn(async (_r: string, _e: string, answer: string) =>
      exchange({ id: 'e1', answer, score: 7, feedback: 'Good.' }),
    ),
    ...overrides,
  } as unknown as RoomApi & {
    addQuestion: ReturnType<typeof vi.fn>;
    hints: ReturnType<typeof vi.fn>;
    answer: ReturnType<typeof vi.fn>;
  };
}

describe('the room session', () => {
  it('shows hints for a question and feedback once the user has answered', async () => {
    const api = fakeApi();
    const s = new RoomSession({ roomId: 'r1', api, hintsEnabled: true, guestPresent: true });
    s.segment('guest', 'What is a closure?');
    s.speechStarted('owner');
    await until(() => s.state.cards[0]?.hints.status === 'ready');
    expect(s.state.cards[0]!.hints).toEqual({
      status: 'ready',
      topic: 'Closures',
      keyPoints: ['keeps its scope'],
    });
    expect(api.addQuestion).toHaveBeenCalledWith('r1', 'What is a closure?');
    s.segment('owner', 'A function with its scope.');
    expect(s.state.answering).toBe(true);
    s.doneAnswering();
    await s.finish();
    await s.settled();
    expect(api.answer).toHaveBeenCalledWith('r1', 'e1', 'A function with its scope.');
    expect(s.state.cards[0]!.feedback).toMatchObject({ status: 'ready' });
  });

  it('never asks for hints without a friend in the room, or with hints off', async () => {
    const api = fakeApi();
    const s = new RoomSession({ roomId: 'r1', api, hintsEnabled: true, guestPresent: false });
    s.segment('guest', 'What is a closure?');
    s.speechStarted('owner');
    s.segment('owner', 'A function.');
    await s.finish();
    await s.settled();
    expect(api.hints).not.toHaveBeenCalled();
    expect(api.answer).toHaveBeenCalled();

    const off = new RoomSession({ roomId: 'r1', api, hintsEnabled: false, guestPresent: true });
    off.segment('guest', 'What is hoisting?');
    off.speechStarted('owner');
    await off.finish();
    expect(api.hints).not.toHaveBeenCalled();
  });

  it('ends the question after the pause and drops small talk', async () => {
    vi.useFakeTimers();
    const api = fakeApi({ hints: vi.fn(async () => ({ smallTalk: true as const, id: 'e1' })) });
    const s = new RoomSession({
      roomId: 'r1',
      api,
      hintsEnabled: true,
      guestPresent: true,
      questionPauseMs: 1_000,
    });
    s.segment('guest', 'Can you hear me okay?');
    expect(api.addQuestion).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(api.addQuestion).toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(10);
    expect(s.state.cards).toEqual([]);
  });

  it('shows why feedback failed', async () => {
    const api = fakeApi({
      answer: vi.fn(async () => {
        throw new ApiError({
          type: 'urn:offerpath:error:ai-unavailable',
          title: 'x',
          status: 503,
          detail: 'Your laptop is offline.',
        });
      }),
    });
    const s = new RoomSession({ roomId: 'r1', api, hintsEnabled: false, guestPresent: true });
    s.segment('guest', 'What is Docker?');
    s.speechStarted('owner');
    s.segment('owner', 'Containers.');
    await s.finish();
    await s.settled();
    expect(s.state.cards[0]!.feedback).toEqual({
      status: 'error',
      message: 'Your laptop is offline.',
    });
  });
});

function localStream() {
  return new FakeStream([new FakeTrack('audio')]) as unknown as MediaStream;
}

function makeCall(
  role: 'owner' | 'guest',
  server: FakeSignalServer,
  net: FakePeerNetwork,
  over: Partial<ConstructorParameters<typeof RoomCall>[0]> = {},
) {
  return new RoomCall({
    role,
    iceServers: [{ urls: ['stun:stun.example.com'] }],
    localStream: localStream(),
    connectSignal: server.connector(role, role === 'owner' ? 'Asha' : 'Ravi'),
    createPeer: net.factory,
    createStream: () => new FakeStream() as unknown as MediaStream,
    connectTimeoutMs: 500,
    ...over,
  });
}

describe('the call (signalling with fakes)', () => {
  it('connects: the owner offers, the friend answers, candidates cross', async () => {
    const server = new FakeSignalServer();
    const net = new FakePeerNetwork();
    const owner = makeCall('owner', server, net);
    const guest = makeCall('guest', server, net);
    await owner.start();
    await until(() => owner.state.state === 'waiting');
    await guest.start();
    await until(() => owner.state.state === 'connected' && guest.state.state === 'connected');
    expect(owner.state.peerName).toBe('Ravi');
    expect(guest.state.peerName).toBe('Asha');
    const kinds = server.log.map((l) => {
      const d = l.data as { description?: { type: string }; candidate?: unknown };
      return `${l.from}:${d.description?.type ?? 'candidate'}`;
    });
    expect(kinds).toContain('owner:offer');
    expect(kinds).toContain('guest:answer');
    expect(kinds).toContain('guest:candidate');
    expect(owner.state.remoteStream?.getAudioTracks()).toHaveLength(1);
  });

  it('goes back to waiting when the friend leaves, and calls again when they return', async () => {
    const server = new FakeSignalServer();
    const net = new FakePeerNetwork();
    const owner = makeCall('owner', server, net);
    const guest = makeCall('guest', server, net);
    await owner.start();
    await guest.start();
    await until(() => owner.state.state === 'connected');
    guest.leave();
    await until(() => owner.state.state === 'waiting');
    const again = makeCall('guest', server, net);
    await again.start();
    await until(() => owner.state.state === 'connected' && again.state.state === 'connected');
  });

  it('says a TURN relay is missing when the networks block the call', async () => {
    const server = new FakeSignalServer();
    const net = new FakePeerNetwork();
    net.blocked = true;
    const states: CallSnapshot[] = [];
    const owner = makeCall('owner', server, net);
    owner.subscribe((s) => states.push(s));
    const guest = makeCall('guest', server, net);
    await owner.start();
    await guest.start();
    await until(() => owner.state.state === 'failed', 3_000);
    expect(owner.state.error).toBe(CALL_FAILED_NO_TURN);
    // It tried an ICE restart first.
    expect(net.peers.some((p) => p.restarts > 0)).toBe(true);
  });

  it('ends for both sides when the room ends', async () => {
    const server = new FakeSignalServer();
    const net = new FakePeerNetwork();
    const owner = makeCall('owner', server, net);
    const guest = makeCall('guest', server, net);
    await owner.start();
    await guest.start();
    await until(() => guest.state.state === 'connected');
    server.push('guest', { type: 'ended' });
    await until(() => guest.state.state === 'ended');
  });

  it('turns the camera on without a new offer', async () => {
    const server = new FakeSignalServer();
    const net = new FakePeerNetwork();
    const owner = makeCall('owner', server, net);
    const guest = makeCall('guest', server, net);
    await owner.start();
    await guest.start();
    await until(() => owner.state.state === 'connected');
    const offers = server.log.length;
    const camera = new FakeTrack('video');
    await owner.setVideo(camera as unknown as MediaStreamTrack);
    const pc = net.peers.find((p) => !p.closed && p.localDescription?.type === 'offer')!;
    expect(pc.transceivers[1]!.sender.track).toBe(camera);
    expect(server.log.length).toBe(offers);
  });
});

describe('signalling transports', () => {
  it('builds the socket address from the API origin', () => {
    expect(
      signalSocketUrl('https://practice.example.com', '/api/v1/practice-room/signal', 't k'),
    ).toBe('wss://practice.example.com/api/v1/practice-room/signal?ticket=t%20k');
    expect(signalSocketUrl('http://localhost:50005', '/api/v1/practice-room/signal', 'x')).toBe(
      'ws://localhost:50005/api/v1/practice-room/signal?ticket=x',
    );
  });

  it('polls over HTTP on the desktop, and sends through its connection', async () => {
    const replies = [
      { messages: [{ type: 'welcome', role: 'owner', peer: null }], cursor: 1, closed: false },
      {
        messages: [{ type: 'peer-joined', peer: { role: 'guest', name: 'Ravi' } }],
        cursor: 2,
        closed: false,
      },
    ];
    const poll = vi.fn(async () => {
      const next = replies.shift();
      if (next) return next;
      await tick(20);
      return { messages: [], cursor: 2, closed: false };
    });
    const send = vi.fn(async () => ({ delivered: true }));
    const api = { poll, send } as unknown as RoomApi;
    const got: string[] = [];
    const channel = await pollingSignal(api, 'r1', { connectionId: 'conn-12345678' })({
      onMessage: (m) => got.push(m.type),
      onClose: vi.fn(),
    });
    await until(() => got.length === 2);
    expect(got).toEqual(['welcome', 'peer-joined']);
    expect(poll.mock.calls[1]).toEqual([
      'r1',
      { connectionId: 'conn-12345678', after: 1, waitMs: 20_000 },
      expect.anything(),
    ]);
    channel.send({ type: 'signal', data: { a: 1 } });
    expect(send).toHaveBeenCalledWith('r1', {
      connectionId: 'conn-12345678',
      message: { type: 'signal', data: { a: 1 } },
    });
    channel.close();
  });
});

describe('the join link', () => {
  it('reads the token from the fragment only when it has the right shape', () => {
    const token = 'a'.repeat(43);
    expect(tokenFromHash(`#${token}`)).toBe(token);
    expect(tokenFromHash('#short')).toBeNull();
    expect(tokenFromHash('')).toBeNull();
  });
});
