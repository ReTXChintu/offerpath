import { randomUUID } from 'node:crypto';

import { Inject, Injectable, Optional } from '@nestjs/common';

import {
  describeAIFailure,
  prepAnswerGraderAgent,
  roomHintsAgent,
  type AIProvider,
  type PrepAnswerGradeOutput,
  type RoomHintsOutput,
} from '@offerpath/ai';
import type { AppConfig } from '@offerpath/config';
import type {
  InterviewPrep,
  PracticeRoom,
  PracticeRoomExchange,
  Prisma,
} from '@offerpath/database';

import { Problems } from '../../../common/http/problem-details.js';
import { APP_CONFIG } from '../../../infrastructure/config/config.module.js';
import { PrismaService } from '../../../infrastructure/prisma/prisma.service.js';
import { RecordingAIProvider } from '../../ai/infrastructure/recording-ai.provider.js';
import { CvService } from '../../interview-prep/application/cv.service.js';
import { InterviewPrepService } from '../../interview-prep/application/interview-prep.service.js';
import { WeakAnswersService } from '../../interview-prep/application/weak-answers.service.js';
import { NoUserAiError, UserAiRouter } from '../../ai/application/user-ai.router.js';
import { AiFallbackService } from '../../settings/application/ai-fallback.service.js';
import {
  LINK_TTL_MS,
  hashRoomToken,
  iceServers,
  joinLink,
  linkState,
  looksLikeRoomToken,
  newRoomToken,
  publicUrlProblem,
  type IceServer,
  type LinkState,
} from '../domain/room-link.js';
import { weakestTopics, type WeakTopic } from '../domain/review.js';

import { RoomSignalGateway } from './room-signal.gateway.js';
import type { RoomServerMessage } from './room-relay.js';

export interface RoomCorrection {
  quote: string;
  problem: string;
  better: string;
}

export interface RoomExchangeView {
  id: string;
  order: number;
  question: string;
  answer: string;
  topic: string;
  keyPoints: string[];
  hintShown: boolean;
  score: number | null;
  corrections: RoomCorrection[];
  mistakes: string[];
  covered: string[];
  missed: string[];
  feedback: string | null;
  improvedAnswer: string | null;
  prepQuestionId: string | null;
  createdAt: string;
  answeredAt: string | null;
  gradedAt: string | null;
}

/** A question that turned out to be small talk: it was removed, no card. */
export interface SmallTalk {
  smallTalk: true;
  id: string;
}

export interface RoomView {
  id: string;
  prepId: string | null;
  title: string;
  technologies: string[];
  hintsEnabled: boolean;
  status: PracticeRoom['status'];
  link: { state: LinkState; expiresAt: string };
  guest: { connected: boolean; name: string | null };
  /** Whether a TURN relay is set: without one, some networks won't connect. */
  turn: boolean;
  iceServers: IceServer[];
  exchanges: RoomExchangeView[];
  weakestTopics: WeakTopic[];
  createdAt: string;
  endedAt: string | null;
}

export interface RoomSummary {
  id: string;
  prepId: string | null;
  title: string;
  status: PracticeRoom['status'];
  guestName: string | null;
  exchanges: number;
  averageScore: number | null;
  createdAt: string;
  endedAt: string | null;
}

export interface RoomReady {
  ready: boolean;
  /** Each thing that's missing, in a sentence. */
  reasons: string[];
  openai: boolean;
  publicUrl: boolean;
  turn: boolean;
}

export interface RoomInput {
  prepId?: string | null;
  title?: string | null;
  technologies?: string[];
  hintsEnabled?: boolean;
}

export interface TranscriptionPass {
  clientSecret: string;
  expiresAt: string;
  model: string;
  url: string;
}

export interface GuestRoomPreview {
  title: string;
  hostName: string;
  state: LinkState;
  /** Someone else is in the room now. */
  occupied: boolean;
}

export interface GuestJoin {
  ticket: string;
  guestId: string;
  signalPath: string;
  iceServers: IceServer[];
  title: string;
  hostName: string;
}

/** A transcription pass lets a page connect within 10 minutes. */
const PASS_SECONDS = 600;
/** The friend's turn ends after this much silence; a question often has pauses. */
const GUEST_SILENCE_MS = 900;
/** The user thinks aloud mid-answer: a longer pause before a turn ends. */
const OWNER_SILENCE_MS = 1_200;

type Full = PracticeRoom & { exchanges: PracticeRoomExchange[]; prep: InterviewPrep | null };

/**
 * The practice room (docs/practice-room.md): a room the user opens for a
 * friend, who joins by link without an account. The two talk over WebRTC
 * (signalled by `RoomSignalGateway`); the owner's page transcribes each side
 * separately with OpenAI and sends the questions and answers here, for live
 * hints and line-by-line feedback.
 *
 * Live hints are allowed only here, and only while a guest who joined by
 * the room's link (and saw that it's a practice room) is connected.
 */
@Injectable()
export class PracticeRoomService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly fallback: AiFallbackService,
    private readonly router: UserAiRouter,
    private readonly preps: InterviewPrepService,
    private readonly cv: CvService,
    private readonly signal: RoomSignalGateway,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    // Answers under 6 go to Learn's Review, as in every way to practise.
    @Optional() private readonly weak?: WeakAnswersService,
  ) {}

  private get env() {
    return this.config.env;
  }

  private get turnConfigured(): boolean {
    return /^turns?:/.test(this.env.PRACTICE_ROOM_TURN_URL.trim());
  }

  async ready(userId: string): Promise<RoomReady> {
    const reasons: string[] = [];
    const openai = this.fallback.available && (await this.fallback.view(userId)).configured;
    if (!openai) {
      reasons.push(
        'Practice rooms write down both voices with your OpenAI key. Add it in Settings → AI.',
      );
    }
    const urlProblem = publicUrlProblem(this.env.PRACTICE_ROOM_PUBLIC_URL);
    if (urlProblem) reasons.push(urlProblem);
    return {
      ready: reasons.length === 0,
      reasons,
      openai,
      publicUrl: !urlProblem,
      turn: this.turnConfigured,
    };
  }

  // -- Rooms ------------------------------------------------------------------

  async create(userId: string, input: RoomInput): Promise<{ room: RoomView; link: string }> {
    const ready = await this.ready(userId);
    if (!ready.ready) throw Problems.badRequest(ready.reasons.join(' '));

    let prep: InterviewPrep | null = null;
    if (input.prepId) {
      prep = await this.prisma.interviewPrep.findFirst({ where: { id: input.prepId, userId } });
      if (!prep) throw Problems.notFound('Interview prep');
    }
    const technologies = [
      ...new Set(
        (input.technologies ?? prep?.technologies ?? []).map((t) => t.trim()).filter(Boolean),
      ),
    ].slice(0, 20);
    const title =
      input.title?.trim() ||
      [prep?.role, prep?.company ? `at ${prep.company}` : null].filter(Boolean).join(' ') ||
      technologies.slice(0, 3).join(', ') ||
      'Practice room';

    const token = newRoomToken();
    const room = await this.prisma.practiceRoom.create({
      data: {
        userId,
        prepId: prep?.id ?? null,
        title: title.slice(0, 120),
        technologies,
        hintsEnabled: input.hintsEnabled ?? true,
        tokenHash: hashRoomToken(token),
        tokenExpiresAt: new Date(Date.now() + LINK_TTL_MS),
      },
    });
    return {
      room: await this.get(userId, room.id),
      link: joinLink(this.env.PRACTICE_ROOM_PUBLIC_URL, token),
    };
  }

  async list(userId: string): Promise<RoomSummary[]> {
    const rooms = await this.prisma.practiceRoom.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      include: { exchanges: { select: { score: true } } },
    });
    return rooms.map((r) => {
      const scores = r.exchanges.map((e) => e.score).filter((s): s is number => s !== null);
      return {
        id: r.id,
        prepId: r.prepId,
        title: r.title,
        status: r.status,
        guestName: r.guestName,
        exchanges: r.exchanges.length,
        averageScore:
          scores.length > 0
            ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10
            : null,
        createdAt: r.createdAt.toISOString(),
        endedAt: r.endedAt?.toISOString() ?? null,
      };
    });
  }

  async get(userId: string, id: string): Promise<RoomView> {
    return this.toView(await this.load(userId, id));
  }

  async update(
    userId: string,
    id: string,
    input: { hintsEnabled?: boolean; title?: string | null },
  ): Promise<RoomView> {
    await this.load(userId, id);
    await this.prisma.practiceRoom.update({
      where: { id },
      data: {
        ...(input.hintsEnabled !== undefined ? { hintsEnabled: input.hintsEnabled } : {}),
        ...(input.title?.trim() ? { title: input.title.trim().slice(0, 120) } : {}),
      },
    });
    return this.get(userId, id);
  }

  /** A new join link; the old one stops working. */
  async newLink(userId: string, id: string): Promise<{ link: string; expiresAt: string }> {
    const room = await this.load(userId, id);
    assertOpen(room);
    const urlProblem = publicUrlProblem(this.env.PRACTICE_ROOM_PUBLIC_URL);
    if (urlProblem) throw Problems.badRequest(urlProblem);
    const token = newRoomToken();
    const expiresAt = new Date(Date.now() + LINK_TTL_MS);
    await this.prisma.practiceRoom.update({
      where: { id },
      data: { tokenHash: hashRoomToken(token), tokenExpiresAt: expiresAt },
    });
    return {
      link: joinLink(this.env.PRACTICE_ROOM_PUBLIC_URL, token),
      expiresAt: expiresAt.toISOString(),
    };
  }

  async end(userId: string, id: string): Promise<RoomView> {
    const room = await this.load(userId, id);
    if (room.status === 'OPEN') {
      await this.prisma.practiceRoom.update({
        where: { id },
        data: { status: 'ENDED', endedAt: new Date() },
      });
    }
    this.signal.endRoom(id);
    return this.get(userId, id);
  }

  async remove(userId: string, id: string): Promise<void> {
    const { count } = await this.prisma.practiceRoom.deleteMany({ where: { id, userId } });
    if (count === 0) throw Problems.notFound('Practice room');
    this.signal.endRoom(id);
  }

  // -- Signalling ---------------------------------------------------------------

  /** A one-time ticket for the owner's signalling WebSocket. */
  async signalTicket(userId: string, id: string): Promise<{ ticket: string; path: string }> {
    const room = await this.load(userId, id);
    assertOpen(room);
    return {
      ticket: this.signal.relay.issueTicket({
        roomId: id,
        role: 'owner',
        participantId: 'owner',
        name: await this.ownerName(userId),
      }),
      path: this.signal.path,
    };
  }

  /** The owner's signalling over HTTP (a long poll), for the desktop app. */
  async poll(
    userId: string,
    id: string,
    input: { connectionId: string; after: number; waitMs: number },
  ): Promise<{ messages: RoomServerMessage[]; cursor: number; closed: boolean }> {
    const room = await this.load(userId, id);
    if (room.status !== 'OPEN') return { messages: [{ type: 'ended' }], cursor: 0, closed: true };
    return this.signal.poll(
      id,
      await this.ownerName(userId),
      input.connectionId,
      input.after,
      input.waitMs,
    );
  }

  async send(
    userId: string,
    id: string,
    input: { connectionId: string; message: unknown },
  ): Promise<{ delivered: boolean }> {
    const room = await this.load(userId, id);
    assertOpen(room);
    return {
      delivered: this.signal.sendFromMailbox(id, input.connectionId, JSON.stringify(input.message)),
    };
  }

  // -- The friend (no account) ------------------------------------------------------

  /** What the join page shows before the friend types their name. */
  async preview(token: string): Promise<GuestRoomPreview> {
    const room = await this.byToken(token);
    return {
      title: room.title,
      hostName: await this.ownerName(room.userId),
      state: linkState(room),
      occupied: this.signal.relay.isGuestConnected(room.id),
    };
  }

  /**
   * The friend joins: a name, and having seen that it's a practice room
   * where their voice is transcribed by AI. One guest at a time; the same
   * guest (by the id their browser keeps) may come back.
   */
  async join(
    token: string,
    input: { name: string; guestId?: string | null; consent: boolean },
  ): Promise<GuestJoin> {
    if (!input.consent) {
      throw Problems.badRequest('Please confirm you understand this is an AI practice room.');
    }
    const room = await this.byToken(token);
    const state = linkState(room);
    if (state === 'ended') throw Problems.conflict('This practice room has ended.');
    if (state === 'expired') {
      throw Problems.conflict('This link has expired. Ask your friend for a new one.');
    }
    const guestId =
      input.guestId && /^[\w-]{8,64}$/.test(input.guestId) ? input.guestId : randomUUID();
    const connected = this.signal.relay.guestId(room.id);
    if (connected && connected !== guestId) {
      throw Problems.conflict('Someone else is already in this room. Only one friend can join.');
    }
    const name = input.name.trim().slice(0, 60);
    await this.prisma.practiceRoom.update({
      where: { id: room.id },
      data: { guestName: name, guestJoinedAt: new Date() },
    });
    return {
      ticket: this.signal.relay.issueTicket({
        roomId: room.id,
        role: 'guest',
        participantId: guestId,
        name,
      }),
      guestId,
      signalPath: this.signal.path,
      iceServers: iceServers(this.env),
      title: room.title,
      hostName: await this.ownerName(room.userId),
    };
  }

  // -- Transcription ------------------------------------------------------------------

  /**
   * A short-lived pass for one OpenAI Realtime transcription-only session:
   * `guest` for the friend's audio (from the call), `owner` for the user's
   * microphone. Two clean streams, so no one has to tell voices apart.
   */
  async transcription(
    userId: string,
    id: string,
    side: 'guest' | 'owner',
  ): Promise<TranscriptionPass> {
    const room = await this.load(userId, id);
    assertOpen(room);
    const openai = await this.fallback.providerFor(userId);
    if (!openai) {
      throw Problems.aiUnavailable(
        'Practice rooms write down both voices with your OpenAI key. Add it in Settings → AI.',
      );
    }
    const model = this.env.OPENAI_TRANSCRIBE_MODEL;
    try {
      const secret = await openai.createRealtimeSecret({
        expiresInSeconds: PASS_SECONDS,
        session: {
          type: 'transcription',
          audio: {
            input: {
              format: { type: 'audio/pcm', rate: 24_000 },
              transcription: { model, prompt: vocabulary(room) },
              // Each side is one person on their own microphone.
              noise_reduction: { type: 'near_field' },
              turn_detection: {
                type: 'server_vad',
                threshold: 0.5,
                prefix_padding_ms: 300,
                silence_duration_ms: side === 'guest' ? GUEST_SILENCE_MS : OWNER_SILENCE_MS,
              },
            },
          },
        },
      });
      return {
        clientSecret: secret.value,
        expiresAt: new Date(secret.expiresAt * 1000).toISOString(),
        model,
        // GA transcription sessions connect by intent, not by model.
        url: 'wss://api.openai.com/v1/realtime?intent=transcription',
      };
    } catch (error) {
      throw Problems.aiUnavailable(describeAIFailure(error, 500));
    }
  }

  // -- Questions, hints and feedback ---------------------------------------------------

  /** A question the friend asked (their turn ended). */
  async addExchange(
    userId: string,
    id: string,
    input: { question: string },
  ): Promise<RoomExchangeView> {
    const room = await this.load(userId, id);
    assertOpen(room);
    for (let attempt = 0; ; attempt++) {
      const last = await this.prisma.practiceRoomExchange.findFirst({
        where: { roomId: id },
        orderBy: { order: 'desc' },
        select: { order: true },
      });
      try {
        const exchange = await this.prisma.practiceRoomExchange.create({
          data: {
            roomId: id,
            order: (last?.order ?? -1) + 1,
            question: input.question.trim().slice(0, 2_000),
          },
        });
        return toExchangeView(exchange);
      } catch (error) {
        if (attempt >= 4 || (error as { code?: string }).code !== 'P2002') throw error;
      }
    }
  }

  /**
   * Live hints: 3-5 key points for the question, on the user's OpenAI key
   * for speed. Only while the room is open, hints are on, and a guest who
   * joined by the room's link is connected (the practice room rule).
   */
  async hints(
    userId: string,
    id: string,
    exchangeId: string,
  ): Promise<RoomExchangeView | SmallTalk> {
    const room = await this.load(userId, id);
    assertOpen(room);
    if (!room.hintsEnabled) throw Problems.conflict('Hints are off in this room.');
    if (!this.signal.relay.isGuestConnected(id)) {
      throw Problems.conflict('Live hints appear only while your friend is in the room.');
    }
    const exchange = findExchange(room, exchangeId);
    if (exchange.keyPoints.length > 0) {
      return toExchangeView(
        await this.prisma.practiceRoomExchange.update({
          where: { id: exchange.id },
          data: { hintShown: true },
        }),
      );
    }
    const hints = await this.keyPoints(userId, room, exchange.question, 'openai');
    if (!hints.isQuestion || hints.keyPoints.length === 0) return this.dropSmallTalk(exchange.id);
    return toExchangeView(
      await this.prisma.practiceRoomExchange.update({
        where: { id: exchange.id },
        data: { topic: hints.topic, keyPoints: hints.keyPoints, hintShown: true },
      }),
    );
  }

  /**
   * The user's answer, graded by the interview-prep grader (CV, honesty,
   * line by line) through the prep router: Claude on the desktop first,
   * the OpenAI key otherwise.
   */
  async answer(
    userId: string,
    id: string,
    exchangeId: string,
    input: { answer: string },
  ): Promise<RoomExchangeView | SmallTalk> {
    const room = await this.load(userId, id);
    const exchange = findExchange(room, exchangeId);
    const answer = input.answer.trim().slice(0, 8_000);
    await this.prisma.practiceRoomExchange.update({
      where: { id: exchange.id },
      data: { answer, answeredAt: new Date() },
    });

    let { keyPoints, topic } = exchange;
    if (keyPoints.length === 0) {
      // Hints were off: the key points are written now, for grading only.
      const hints = await this.keyPoints(userId, room, exchange.question, 'router');
      if (!hints.isQuestion || hints.keyPoints.length === 0) return this.dropSmallTalk(exchange.id);
      ({ keyPoints, topic } = hints);
    }

    const resume = room.prep?.resumeText ?? (await this.cv.fromProfile(userId));
    let grade: PrepAnswerGradeOutput;
    try {
      ({ result: grade } = await this.router.run(userId, (provider) =>
        prepAnswerGraderAgent.run(
          provider,
          { question: exchange.question, keyPoints, answer, role: room.prep?.role ?? null, resume },
          { userId },
        ),
      ));
    } catch (error) {
      if (error instanceof NoUserAiError) throw Problems.aiUnavailable(error.message);
      throw Problems.aiUnavailable(describeAIFailure(error));
    }

    const saved = await this.prisma.practiceRoomExchange.update({
      where: { id: exchange.id },
      data: {
        topic,
        keyPoints,
        score: grade.score,
        corrections: (grade.corrections ?? []) as Prisma.InputJsonArray,
        mistakes: grade.mistakes ?? [],
        covered: grade.covered,
        missed: grade.missed,
        feedback: grade.feedback,
        improvedAnswer: grade.improvedAnswer || null,
        gradedAt: new Date(),
      },
    });
    // Under 6: a card in Learn's Review queue (docs/learn.md).
    await this.weak?.send(userId, [
      {
        source: 'practice',
        refId: `room:${saved.id}`,
        topic: saved.topic || null,
        question: saved.question,
        score: saved.score,
        said: saved.answer,
        better: saved.improvedAnswer,
        note: saved.missed.length ? `You missed: ${saved.missed.join('; ')}.` : null,
        label: 'From a practice room',
        prepId: room.prepId,
        link: { kind: 'path', path: `/practice-room/${room.id}`, label: 'Open the room review' },
      },
    ]);
    return toExchangeView(saved);
  }

  /** Adds the question to the linked prep's practice questions (once). */
  async addToPrep(
    userId: string,
    id: string,
    exchangeId: string,
  ): Promise<{ prepQuestionId: string }> {
    const room = await this.load(userId, id);
    if (!room.prepId) throw Problems.badRequest('This room is not linked to an interview prep.');
    const exchange = findExchange(room, exchangeId);
    if (exchange.prepQuestionId) return { prepQuestionId: exchange.prepQuestionId };
    if (exchange.keyPoints.length === 0) {
      throw Problems.conflict('This question has no key points yet. Answer it first.');
    }
    const question = await this.preps.addQuestion(userId, room.prepId, {
      topic: exchange.topic || 'Practice room',
      question: exchange.question,
      keyPoints: exchange.keyPoints,
    });
    await this.prisma.practiceRoomExchange.update({
      where: { id: exchange.id },
      data: { prepQuestionId: question.id },
    });
    return { prepQuestionId: question.id };
  }

  // -- Helpers --------------------------------------------------------------------

  private async keyPoints(
    userId: string,
    room: Full,
    question: string,
    via: 'openai' | 'router',
  ): Promise<RoomHintsOutput> {
    const input = {
      question,
      role: room.prep?.role ?? null,
      company: room.prep?.company ?? null,
      jobDescription: room.prep?.jobDescription ?? null,
      technologies: room.technologies,
      resume: room.prep?.resumeText ?? (await this.cv.fromProfile(userId)),
    };
    try {
      if (via === 'router') {
        return (
          await this.router.run(userId, (provider) =>
            roomHintsAgent.run(provider, input, { userId }),
          )
        ).result;
      }
      const openai = await this.fallback.providerFor(userId);
      if (!openai) {
        throw Problems.aiUnavailable('Live hints run on your OpenAI key. Add it in Settings → AI.');
      }
      const provider: AIProvider = new RecordingAIProvider(openai, this.prisma);
      return await roomHintsAgent.run(provider, input, { userId });
    } catch (error) {
      if (error instanceof NoUserAiError) throw Problems.aiUnavailable(error.message);
      if (error instanceof Error && 'getStatus' in error) throw error;
      throw Problems.aiUnavailable(describeAIFailure(error));
    }
  }

  private async dropSmallTalk(exchangeId: string): Promise<SmallTalk> {
    await this.prisma.practiceRoomExchange.deleteMany({ where: { id: exchangeId } });
    return { smallTalk: true, id: exchangeId };
  }

  private async ownerName(userId: string): Promise<string> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { displayName: true },
    });
    return user?.displayName?.trim() || 'Your friend';
  }

  private async byToken(token: string): Promise<PracticeRoom> {
    if (!looksLikeRoomToken(token)) throw Problems.notFound('Practice room');
    const room = await this.prisma.practiceRoom.findUnique({
      where: { tokenHash: hashRoomToken(token) },
    });
    if (!room) throw Problems.notFound('Practice room');
    return room;
  }

  private async load(userId: string, id: string): Promise<Full> {
    const room = await this.prisma.practiceRoom.findFirst({
      where: { id, userId },
      include: { exchanges: { orderBy: { order: 'asc' } }, prep: true },
    });
    if (!room) throw Problems.notFound('Practice room');
    return room;
  }

  private toView(room: Full): RoomView {
    const presence = this.signal.relay.presence(room.id);
    const exchanges = room.exchanges.map(toExchangeView);
    return {
      id: room.id,
      prepId: room.prepId,
      title: room.title,
      technologies: room.technologies,
      hintsEnabled: room.hintsEnabled,
      status: room.status,
      link: { state: linkState(room), expiresAt: room.tokenExpiresAt.toISOString() },
      guest: { connected: !!presence.guest, name: presence.guest?.name ?? room.guestName },
      turn: this.turnConfigured,
      iceServers: iceServers(this.env),
      exchanges,
      weakestTopics: weakestTopics(exchanges),
      createdAt: room.createdAt.toISOString(),
      endedAt: room.endedAt?.toISOString() ?? null,
    };
  }
}

function assertOpen(room: PracticeRoom): void {
  if (room.status !== 'OPEN') {
    throw Problems.conflict('This practice room has ended. Open a new one to practise again.');
  }
}

function findExchange(room: Full, exchangeId: string): PracticeRoomExchange {
  const exchange = room.exchanges.find((e) => e.id === exchangeId);
  if (!exchange) throw Problems.notFound('Question');
  return exchange;
}

function toCorrections(value: unknown): RoomCorrection[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((c) => {
    const o = (c ?? {}) as Record<string, unknown>;
    return typeof o.quote === 'string' &&
      typeof o.problem === 'string' &&
      typeof o.better === 'string'
      ? [{ quote: o.quote, problem: o.problem, better: o.better }]
      : [];
  });
}

export function toExchangeView(e: PracticeRoomExchange): RoomExchangeView {
  return {
    id: e.id,
    order: e.order,
    question: e.question,
    answer: e.answer,
    topic: e.topic,
    keyPoints: e.keyPoints,
    hintShown: e.hintShown,
    score: e.score,
    corrections: toCorrections(e.corrections),
    mistakes: e.mistakes,
    covered: e.covered,
    missed: e.missed,
    feedback: e.feedback,
    improvedAnswer: e.improvedAnswer,
    prepQuestionId: e.prepQuestionId,
    createdAt: e.createdAt.toISOString(),
    answeredAt: e.answeredAt?.toISOString() ?? null,
    gradedAt: e.gradedAt?.toISOString() ?? null,
  };
}

/** Words to expect, so the captions spell the technologies right. */
function vocabulary(room: Full): string {
  return [
    'A job interview practice conversation.',
    room.prep?.role ? `Role: ${room.prep.role}.` : '',
    room.technologies.length > 0 ? `Technologies: ${room.technologies.join(', ')}.` : '',
  ]
    .filter(Boolean)
    .join(' ')
    .slice(0, 400);
}
