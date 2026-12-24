import type { AppConfig } from '@offerpath/config';

import type { PrismaService } from '../../../infrastructure/prisma/prisma.service.js';
import type { CvService } from '../../interview-prep/application/cv.service.js';
import type { InterviewPrepService } from '../../interview-prep/application/interview-prep.service.js';
import type { PrepAiRouter } from '../../interview-prep/application/prep-ai.router.js';
import type { AiFallbackService } from '../../settings/application/ai-fallback.service.js';
import { hashRoomToken } from '../domain/room-link.js';

import { PracticeRoomService, type RoomExchangeView } from './practice-room.service.js';
import { RoomRelay, type RoomServerMessage, type RoomTransport } from './room-relay.js';
import type { RoomSignalGateway } from './room-signal.gateway.js';

type Row = Record<string, unknown> & { id: string };

const ENV = {
  PRACTICE_ROOM_PUBLIC_URL: 'https://practice.example.com',
  PRACTICE_ROOM_STUN_URLS: 'stun:stun.l.google.com:19302',
  PRACTICE_ROOM_TURN_URL: '',
  PRACTICE_ROOM_TURN_USERNAME: '',
  PRACTICE_ROOM_TURN_CREDENTIAL: '',
  OPENAI_TRANSCRIBE_MODEL: 'gpt-transcribe',
};

const GRADE = {
  score: 6,
  covered: ['B-tree lookup'],
  missed: ['write cost'],
  mistakes: ['Indexes do slow down writes'],
  corrections: [
    {
      quote: 'indexes never slow anything',
      problem: 'They slow writes.',
      better: 'They cost writes.',
    },
  ],
  improvedAnswer: 'An index is a B-tree...',
  feedback: 'Mention the write cost.',
};

/** Prisma, the AI and the signalling gateway, in memory. */
function setup(options: { env?: Partial<typeof ENV>; openaiKey?: boolean } = {}) {
  let seq = 0;
  const id = (p: string) => `${p}${++seq}`;
  const rooms: Row[] = [];
  const exchanges: Row[] = [];
  const now = () => new Date();

  const withRoomIncludes = (room: Row) => ({
    ...room,
    prep: null,
    exchanges: exchanges
      .filter((e) => e.roomId === room.id)
      .sort((a, b) => (a.order as number) - (b.order as number)),
  });

  const prisma = {
    user: { findUnique: async () => ({ displayName: 'Asha' }) },
    interviewPrep: { findFirst: async () => null },
    aIInteraction: { create: async () => ({}) },
    practiceRoom: {
      create: async ({ data }: { data: Row }) => {
        const row = {
          ...data,
          id: id('room'),
          status: 'OPEN',
          guestName: null,
          createdAt: now(),
          endedAt: null,
        } as Row;
        rooms.push(row);
        return row;
      },
      findFirst: async ({ where }: { where: { id: string; userId: string } }) => {
        const room = rooms.find((r) => r.id === where.id && r.userId === where.userId);
        return room ? withRoomIncludes(room) : null;
      },
      findUnique: async ({ where }: { where: { tokenHash: string } }) =>
        rooms.find((r) => r.tokenHash === where.tokenHash) ?? null,
      findMany: async () => rooms.map(withRoomIncludes),
      update: async ({ where, data }: { where: { id: string }; data: Row }) => {
        const room = rooms.find((r) => r.id === where.id)!;
        Object.assign(room, data);
        return room;
      },
      deleteMany: async ({ where }: { where: { id: string; userId: string } }) => {
        const i = rooms.findIndex((r) => r.id === where.id && r.userId === where.userId);
        if (i < 0) return { count: 0 };
        rooms.splice(i, 1);
        return { count: 1 };
      },
    },
    practiceRoomExchange: {
      findFirst: async ({ where }: { where: { roomId: string } }) =>
        exchanges
          .filter((e) => e.roomId === where.roomId)
          .sort((a, b) => (b.order as number) - (a.order as number))[0] ?? null,
      create: async ({ data }: { data: Row }) => {
        const row = {
          answer: '',
          topic: '',
          keyPoints: [],
          hintShown: false,
          score: null,
          corrections: null,
          mistakes: [],
          covered: [],
          missed: [],
          feedback: null,
          improvedAnswer: null,
          prepQuestionId: null,
          answeredAt: null,
          gradedAt: null,
          createdAt: now(),
          ...data,
          id: id('ex'),
        } as Row;
        exchanges.push(row);
        return row;
      },
      update: async ({ where, data }: { where: { id: string }; data: Row }) => {
        const row = exchanges.find((e) => e.id === where.id)!;
        Object.assign(row, data);
        return row;
      },
      deleteMany: async ({ where }: { where: { id: string } }) => {
        const i = exchanges.findIndex((e) => e.id === where.id);
        if (i >= 0) exchanges.splice(i, 1);
        return { count: i >= 0 ? 1 : 0 };
      },
    },
  } as unknown as PrismaService;

  const hintCalls: string[] = [];
  let hintReply = {
    isQuestion: true,
    topic: 'Indexes',
    keyPoints: ['B-tree lookup', 'write cost'],
  };
  const openai = {
    name: 'openai',
    structured: async (req: { context: { agent: string } }) => {
      hintCalls.push(req.context.agent);
      return {
        data: hintReply,
        usage: { promptTokens: 1, completionTokens: 1 },
        model: 'm',
        latencyMs: 1,
        repairAttempts: 0,
      };
    },
    createRealtimeSecret: jest.fn(async () => ({ value: 'ek_test', expiresAt: 2_000_000_000 })),
  };
  const fallback = {
    available: true,
    view: async () => ({ configured: options.openaiKey ?? true }),
    providerFor: async () => ((options.openaiKey ?? true) ? openai : null),
  } as unknown as AiFallbackService;

  const graderInputs: unknown[] = [];
  const router = {
    run: async (_userId: string, call: (p: unknown) => Promise<unknown>) => {
      const provider = {
        structured: async (req: { context: { agent: string }; prompt: unknown }) => {
          if (req.context.agent === 'interview-prep-grader') {
            graderInputs.push(req.prompt);
            return { data: GRADE };
          }
          return { data: hintReply };
        },
      };
      return { result: await call(provider), source: 'desktop' };
    },
  } as unknown as PrepAiRouter;

  const addedQuestions: unknown[] = [];
  const preps = {
    addQuestion: async (_u: string, _p: string, input: unknown) => {
      addedQuestions.push(input);
      return { id: 'pq1' };
    },
  } as unknown as InterviewPrepService;
  const cv = {
    fromProfile: async () => 'Built a payments ledger on PostgreSQL.',
  } as unknown as CvService;

  const relay = new RoomRelay();
  const gateway = {
    relay,
    path: '/api/v1/practice-room/signal',
    endRoom: (roomId: string) => relay.endRoom(roomId),
  } as unknown as RoomSignalGateway;

  const config = { env: { ...ENV, ...options.env } } as unknown as AppConfig;
  const service = new PracticeRoomService(prisma, fallback, router, preps, cv, gateway, config);

  return {
    service,
    rooms,
    exchanges,
    relay,
    openai,
    hintCalls,
    graderInputs,
    addedQuestions,
    setHintReply: (r: typeof hintReply) => {
      hintReply = r;
    },
  };
}

class Sink implements RoomTransport {
  readonly got: RoomServerMessage[] = [];
  send(m: RoomServerMessage): void {
    this.got.push(m);
  }
  close(): void {}
}

const tokenOf = (link: string) => link.split('#')[1]!;

/** A room, with the friend in it through the link. */
async function roomWithGuest(t: ReturnType<typeof setup>) {
  const { room, link } = await t.service.create('u1', { title: 'Backend practice' });
  const join = await t.service.join(tokenOf(link), { name: 'Ravi', consent: true });
  const ticket = t.relay.redeemTicket(join.ticket)!;
  t.relay.attach(room.id, ticket, new Sink());
  return { room, link, join };
}

describe('PracticeRoomService', () => {
  it('says what is missing instead of giving a link that cannot work', async () => {
    const t = setup({ env: { PRACTICE_ROOM_PUBLIC_URL: '' }, openaiKey: false });
    const ready = await t.service.ready('u1');
    expect(ready.ready).toBe(false);
    expect(ready.publicUrl).toBe(false);
    expect(ready.openai).toBe(false);
    expect(ready.reasons.join(' ')).toMatch(/PRACTICE_ROOM_PUBLIC_URL/);
    expect(ready.reasons.join(' ')).toMatch(/OpenAI key/);
    await expect(t.service.create('u1', {})).rejects.toMatchObject({ status: 400 });
  });

  it('makes a room with a link whose token is stored only as a hash', async () => {
    const t = setup();
    const { room, link } = await t.service.create('u1', { technologies: ['PostgreSQL'] });
    expect(link).toMatch(/^https:\/\/practice\.example\.com\/room\.html#[A-Za-z0-9_-]{43}$/);
    expect(t.rooms[0]!.tokenHash).toBe(hashRoomToken(tokenOf(link)));
    expect(JSON.stringify(t.rooms[0])).not.toContain(tokenOf(link));
    expect(room.title).toBe('PostgreSQL');
    expect(room.link.state).toBe('open');
    expect(room.iceServers).toEqual([{ urls: ['stun:stun.l.google.com:19302'] }]);
    expect(room.turn).toBe(false);
  });

  it('lets a friend join with a name, after the practice-room notice', async () => {
    const t = setup();
    const { link } = await t.service.create('u1', {});
    const preview = await t.service.preview(tokenOf(link));
    expect(preview).toMatchObject({ hostName: 'Asha', state: 'open', occupied: false });
    await expect(
      t.service.join(tokenOf(link), { name: 'Ravi', consent: false }),
    ).rejects.toMatchObject({ status: 400 });
    const join = await t.service.join(tokenOf(link), { name: ' Ravi ', consent: true });
    expect(join.ticket).toBeTruthy();
    expect(join.signalPath).toBe('/api/v1/practice-room/signal');
    expect(t.rooms[0]!.guestName).toBe('Ravi');
  });

  it('refuses unknown, expired and ended links', async () => {
    const t = setup();
    await expect(t.service.preview('nope')).rejects.toMatchObject({ status: 404 });
    const { room, link } = await t.service.create('u1', {});
    t.rooms[0]!.tokenExpiresAt = new Date(Date.now() - 1);
    await expect(
      t.service.join(tokenOf(link), { name: 'Ravi', consent: true }),
    ).rejects.toMatchObject({ status: 409 });
    const fresh = await t.service.newLink('u1', room.id);
    expect(fresh.link).not.toBe(link);
    await expect(t.service.preview(tokenOf(link))).rejects.toMatchObject({ status: 404 });
    await t.service.end('u1', room.id);
    await expect(
      t.service.join(tokenOf(fresh.link), { name: 'Ravi', consent: true }),
    ).rejects.toMatchObject({ status: 409 });
  });

  it('lets one friend in at a time', async () => {
    const t = setup();
    const { link } = await roomWithGuest(t);
    await expect(
      t.service.join(tokenOf(link), { name: 'Someone', consent: true }),
    ).rejects.toMatchObject({ status: 409 });
  });

  it('gives live hints only while the friend is in the room, and only with hints on', async () => {
    const t = setup();
    const { room } = await t.service.create('u1', {});
    const q = await t.service.addExchange('u1', room.id, {
      question: 'How does an index speed up a query?',
    });
    await expect(t.service.hints('u1', room.id, q.id)).rejects.toMatchObject({ status: 409 });
    expect(t.hintCalls).toEqual([]);

    const withGuest = await roomWithGuest(t);
    const q2 = await t.service.addExchange('u1', withGuest.room.id, { question: 'What is MVCC?' });
    const hinted = (await t.service.hints('u1', withGuest.room.id, q2.id)) as RoomExchangeView;
    expect(hinted.keyPoints).toEqual(['B-tree lookup', 'write cost']);
    expect(hinted.hintShown).toBe(true);
    expect(hinted.topic).toBe('Indexes');
    expect(t.hintCalls).toEqual(['practice-room-hints']);

    await t.service.update('u1', withGuest.room.id, { hintsEnabled: false });
    const q3 = await t.service.addExchange('u1', withGuest.room.id, { question: 'Why Redis?' });
    await expect(t.service.hints('u1', withGuest.room.id, q3.id)).rejects.toMatchObject({
      status: 409,
    });
  });

  it('grades the answer with the prep grader, line by line', async () => {
    const t = setup();
    const { room } = await roomWithGuest(t);
    const q = await t.service.addExchange('u1', room.id, { question: 'How do indexes work?' });
    await t.service.hints('u1', room.id, q.id);
    const graded = (await t.service.answer('u1', room.id, q.id, {
      answer: 'indexes never slow anything',
    })) as RoomExchangeView;
    expect(graded.score).toBe(6);
    expect(graded.corrections[0]).toEqual(GRADE.corrections[0]);
    expect(graded.improvedAnswer).toBe('An index is a B-tree...');
    expect(graded.answer).toBe('indexes never slow anything');
    expect(JSON.stringify(t.graderInputs[0])).toContain('payments ledger');
    const view = await t.service.get('u1', room.id);
    expect(view.weakestTopics).toEqual([{ topic: 'Indexes', averageScore: 6, questions: 1 }]);
  });

  it('writes key points for grading when hints were off, without showing them', async () => {
    const t = setup();
    const { room } = await t.service.create('u1', { hintsEnabled: false });
    const q = await t.service.addExchange('u1', room.id, { question: 'What is a JOIN?' });
    const graded = (await t.service.answer('u1', room.id, q.id, {
      answer: 'It combines rows.',
    })) as RoomExchangeView;
    expect(graded.keyPoints).toEqual(['B-tree lookup', 'write cost']);
    expect(graded.hintShown).toBe(false);
    expect(graded.score).toBe(6);
  });

  it('drops small talk instead of grading it', async () => {
    const t = setup();
    const { room } = await roomWithGuest(t);
    t.setHintReply({ isQuestion: false, topic: 'Small talk', keyPoints: [] });
    const q = await t.service.addExchange('u1', room.id, { question: 'Can you hear me?' });
    await expect(t.service.hints('u1', room.id, q.id)).resolves.toEqual({
      smallTalk: true,
      id: q.id,
    });
    expect(t.exchanges).toHaveLength(0);
  });

  it('adds a question to the linked prep once', async () => {
    const t = setup();
    const { room } = await roomWithGuest(t);
    t.rooms[0]!.prepId = 'prep1';
    const q = await t.service.addExchange('u1', room.id, { question: 'What is MVCC?' });
    await t.service.hints('u1', room.id, q.id);
    await expect(t.service.addToPrep('u1', room.id, q.id)).resolves.toEqual({
      prepQuestionId: 'pq1',
    });
    await t.service.addToPrep('u1', room.id, q.id);
    expect(t.addedQuestions).toEqual([
      { topic: 'Indexes', question: 'What is MVCC?', keyPoints: ['B-tree lookup', 'write cost'] },
    ]);
  });

  it('mints a transcription-only pass for each side', async () => {
    const t = setup();
    const { room } = await t.service.create('u1', { technologies: ['React'] });
    const pass = await t.service.transcription('u1', room.id, 'guest');
    expect(pass.url).toBe('wss://api.openai.com/v1/realtime?intent=transcription');
    expect(pass.clientSecret).toBe('ek_test');
    type Session = {
      type: string;
      audio: {
        input: {
          transcription: { model: string; prompt: string };
          turn_detection: { type: string };
        };
      };
    };
    const session = (
      t.openai.createRealtimeSecret.mock.calls[0] as unknown as [{ session: Session }]
    )[0].session;
    expect(session.type).toBe('transcription');
    expect(session.audio.input.transcription.model).toBe('gpt-transcribe');
    expect(session.audio.input.transcription.prompt).toContain('React');
    expect(session.audio.input.turn_detection.type).toBe('server_vad');
  });

  it('keeps every room to its owner', async () => {
    const t = setup();
    const { room } = await t.service.create('u1', {});
    await expect(t.service.get('u2', room.id)).rejects.toMatchObject({ status: 404 });
    await expect(t.service.signalTicket('u2', room.id)).rejects.toMatchObject({ status: 404 });
  });
});
