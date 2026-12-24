import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import { useApi, type ApiRequest } from '../../context';
import { ApiError } from '../api';

/**
 * Practice room (`docs/practice-room.md`): the API's types and calls. The
 * call itself (WebRTC, signalling, transcription, turns) is in the other
 * files of this folder.
 */

export type RoomStatus = 'OPEN' | 'ENDED';
export type LinkState = 'open' | 'expired' | 'ended';

export interface IceServer {
  urls: string[];
  username?: string;
  credential?: string;
}

export interface RoomCorrection {
  /** The user's own words. */
  quote: string;
  problem: string;
  better: string;
}

export interface RoomExchange {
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

/** The API's reply when a "question" was small talk: it was removed. */
export interface SmallTalk {
  smallTalk: true;
  id: string;
}

export function isSmallTalk(value: RoomExchange | SmallTalk): value is SmallTalk {
  return (value as SmallTalk).smallTalk === true;
}

export interface WeakTopic {
  topic: string;
  averageScore: number;
  questions: number;
}

export interface RoomView {
  id: string;
  prepId: string | null;
  title: string;
  technologies: string[];
  hintsEnabled: boolean;
  status: RoomStatus;
  link: { state: LinkState; expiresAt: string };
  guest: { connected: boolean; name: string | null };
  turn: boolean;
  iceServers: IceServer[];
  exchanges: RoomExchange[];
  weakestTopics: WeakTopic[];
  createdAt: string;
  endedAt: string | null;
}

export interface RoomSummary {
  id: string;
  prepId: string | null;
  title: string;
  status: RoomStatus;
  guestName: string | null;
  exchanges: number;
  averageScore: number | null;
  createdAt: string;
  endedAt: string | null;
}

export interface RoomReady {
  ready: boolean;
  reasons: string[];
  openai: boolean;
  publicUrl: boolean;
  turn: boolean;
}

export interface RoomInput {
  prepId?: string | null;
  title?: string;
  technologies?: string[];
  hintsEnabled?: boolean;
}

export interface TranscriptionPass {
  clientSecret: string;
  expiresAt: string;
  model: string;
  /** `wss://api.openai.com/v1/realtime?intent=transcription` */
  url: string;
}

export type RoomRole = 'owner' | 'guest';

/** What the signalling server sends (`RoomServerMessage` on the API). */
export type RoomServerMessage =
  | { type: 'welcome'; role: RoomRole; peer: { role: RoomRole; name: string } | null }
  | { type: 'peer-joined'; peer: { role: RoomRole; name: string } }
  | { type: 'peer-left'; role: RoomRole }
  | { type: 'signal'; from: RoomRole; data: unknown }
  | { type: 'ended' }
  | { type: 'replaced' };

export interface PollReply {
  messages: RoomServerMessage[];
  cursor: number;
  closed: boolean;
}

/** The friend's side: no account, the link's token. */
export interface GuestRoomPreview {
  title: string;
  hostName: string;
  state: LinkState;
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

/** The sentence for a failed room call. */
export function roomErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    const detail = error.problem.detail?.trim() ?? '';
    if (error.status === 0) return error.message;
    if (error.status === 429) return `Too many tries. ${detail}`.trim();
    return detail.length > 0 ? detail : error.message;
  }
  if (error instanceof Error && error.message) return error.message;
  return "Couldn't reach the Offerpath server. Check your connection.";
}

const roomPath = (id: string) => `/practice-rooms/${encodeURIComponent(id)}`;
const exchangePath = (id: string, exchangeId: string) =>
  `${roomPath(id)}/exchanges/${encodeURIComponent(exchangeId)}`;

/** The owner's calls, over the learning pages' client. */
export function roomApi(api: ApiRequest) {
  return {
    ready: () => api<RoomReady>('/practice-rooms/ready'),
    list: async () => (await api<{ rooms: RoomSummary[] }>('/practice-rooms')).rooms ?? [],
    create: (input: RoomInput) => {
      const technologies = (input.technologies ?? []).map((t) => t.trim()).filter(Boolean);
      const title = input.title?.trim() ?? '';
      return api<{ room: RoomView; link: string }>('/practice-rooms', {
        method: 'POST',
        body: {
          ...(input.prepId ? { prepId: input.prepId } : {}),
          ...(technologies.length > 0 ? { technologies } : {}),
          ...(title.length > 0 ? { title } : {}),
          ...(input.hintsEnabled !== undefined ? { hintsEnabled: input.hintsEnabled } : {}),
        },
      });
    },
    get: (id: string) => api<RoomView>(roomPath(id)),
    update: (id: string, body: { hintsEnabled?: boolean; title?: string }) =>
      api<RoomView>(roomPath(id), { method: 'PATCH', body }),
    newLink: (id: string) =>
      api<{ link: string; expiresAt: string }>(`${roomPath(id)}/link`, { method: 'POST' }),
    end: (id: string) => api<RoomView>(`${roomPath(id)}/end`, { method: 'POST' }),
    remove: (id: string) => api<void>(roomPath(id), { method: 'DELETE' }),
    signalTicket: (id: string) =>
      api<{ ticket: string; path: string }>(`${roomPath(id)}/signal-ticket`, { method: 'POST' }),
    poll: (
      id: string,
      body: { connectionId: string; after: number; waitMs: number },
      signal?: AbortSignal,
    ) =>
      api<PollReply>(`${roomPath(id)}/signal/poll`, {
        method: 'POST',
        body,
        ...(signal ? { signal } : {}),
      }),
    send: (id: string, body: { connectionId: string; message: unknown }) =>
      api<{ delivered: boolean }>(`${roomPath(id)}/signal/send`, { method: 'POST', body }),
    transcription: (id: string, side: 'guest' | 'owner') =>
      api<TranscriptionPass>(`${roomPath(id)}/transcription`, {
        method: 'POST',
        body: { side },
      }),
    addQuestion: (id: string, question: string) =>
      api<RoomExchange>(`${roomPath(id)}/exchanges`, {
        method: 'POST',
        body: { question: question.trim().slice(0, 2000) },
      }),
    hints: (id: string, exchangeId: string) =>
      api<RoomExchange | SmallTalk>(`${exchangePath(id, exchangeId)}/hints`, { method: 'POST' }),
    answer: (id: string, exchangeId: string, answer: string) =>
      api<RoomExchange | SmallTalk>(`${exchangePath(id, exchangeId)}/answer`, {
        method: 'POST',
        body: { answer: answer.trim().slice(0, 8000) },
      }),
    addToPrep: (id: string, exchangeId: string) =>
      api<{ prepQuestionId: string }>(`${exchangePath(id, exchangeId)}/add-to-prep`, {
        method: 'POST',
      }),
  };
}

export type RoomApi = ReturnType<typeof roomApi>;

/** The friend's calls. Public: the token is the only credential. */
export function guestApi(api: ApiRequest) {
  return {
    preview: (token: string) =>
      api<GuestRoomPreview>('/practice-room-guest/room', { method: 'POST', body: { token } }),
    join: (token: string, name: string, guestId: string | null) =>
      api<GuestJoin>('/practice-room-guest/join', {
        method: 'POST',
        body: { token, name: name.trim(), consent: true, ...(guestId ? { guestId } : {}) },
      }),
  };
}

export type GuestApi = ReturnType<typeof guestApi>;

export function useRoomApi(): RoomApi {
  const api = useApi();
  return useMemo(() => roomApi(api), [api]);
}

export const roomKeys = {
  all: ['practice-rooms'] as const,
  ready: ['practice-rooms', 'ready'] as const,
  list: ['practice-rooms', 'list'] as const,
  room: (id: string) => ['practice-rooms', 'room', id] as const,
};

export function useRoomReady() {
  const api = useRoomApi();
  return useQuery({ queryKey: roomKeys.ready, queryFn: () => api.ready() });
}

export function useRooms() {
  const api = useRoomApi();
  return useQuery({ queryKey: roomKeys.list, queryFn: () => api.list() });
}

export function useRoom(id: string, refetchInterval: number | false = false) {
  const api = useRoomApi();
  return useQuery({
    queryKey: roomKeys.room(id),
    queryFn: () => api.get(id),
    enabled: !!id,
    refetchInterval,
  });
}

export function useCreateRoom() {
  const api = useRoomApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: RoomInput) => api.create(input),
    onSuccess: ({ room }) => {
      qc.setQueryData(roomKeys.room(room.id), room);
      void qc.invalidateQueries({ queryKey: roomKeys.list });
    },
  });
}

export function useDeleteRoom() {
  const api = useRoomApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.remove(id),
    onSuccess: () => void qc.invalidateQueries({ queryKey: roomKeys.list }),
  });
}

/** Rounded to one decimal, "–" when nothing was graded. */
export function formatScore(score: number | null): string {
  return score === null ? '–' : `${Math.round(score * 10) / 10}/10`;
}

/**
 * The join link's token, from the page's fragment (`/room.html#<token>`).
 * A fragment never reaches a server or a Referer.
 */
export function tokenFromHash(hash: string): string | null {
  const token = hash.replace(/^#/, '').trim();
  return /^[A-Za-z0-9_-]{43}$/.test(token) ? token : null;
}
