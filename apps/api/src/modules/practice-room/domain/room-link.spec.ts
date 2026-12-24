import {
  LINK_TTL_MS,
  hashRoomToken,
  iceServers,
  joinLink,
  linkState,
  looksLikeRoomToken,
  newRoomToken,
  publicUrlProblem,
} from './room-link.js';
import { weakestTopics } from './review.js';

describe('room tokens', () => {
  it('are long, random and URL-safe', () => {
    const a = newRoomToken();
    const b = newRoomToken();
    expect(a).not.toBe(b);
    expect(looksLikeRoomToken(a)).toBe(true);
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it('are stored only as a hash', () => {
    const token = newRoomToken();
    expect(hashRoomToken(token)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashRoomToken(token)).toBe(hashRoomToken(token));
    expect(hashRoomToken(token)).not.toContain(token);
  });

  it('refuse anything that is not a token shape', () => {
    expect(looksLikeRoomToken('')).toBe(false);
    expect(looksLikeRoomToken('short')).toBe(false);
    expect(looksLikeRoomToken('a'.repeat(42) + '!')).toBe(false);
    expect(looksLikeRoomToken(42)).toBe(false);
  });
});

describe('link expiry', () => {
  const now = new Date('2026-12-24T10:00:00Z');
  const made = (offsetMs: number) => new Date(now.getTime() + offsetMs);

  it('is open for three hours after it is made', () => {
    expect(LINK_TTL_MS).toBe(3 * 60 * 60 * 1000);
    expect(linkState({ status: 'OPEN', tokenExpiresAt: made(1000) }, now)).toBe('open');
    expect(linkState({ status: 'OPEN', tokenExpiresAt: made(0) }, now)).toBe('expired');
    expect(linkState({ status: 'OPEN', tokenExpiresAt: made(-1) }, now)).toBe('expired');
  });

  it('stops working when the room ends, even before it expires', () => {
    expect(linkState({ status: 'ENDED', tokenExpiresAt: made(LINK_TTL_MS) }, now)).toBe('ended');
  });
});

describe('the public join address', () => {
  it('must be set, and https outside localhost', () => {
    expect(publicUrlProblem('')).toMatch(/PRACTICE_ROOM_PUBLIC_URL/);
    expect(publicUrlProblem('not a url')).toMatch(/not a valid/);
    expect(publicUrlProblem('http://187.127.179.114:50004')).toMatch(/https/);
    expect(publicUrlProblem('https://practice.example.com')).toBeNull();
    expect(publicUrlProblem('http://localhost:50004')).toBeNull();
  });

  it('puts the token in the fragment', () => {
    expect(joinLink('https://practice.example.com/', 'abc')).toBe(
      'https://practice.example.com/room.html#abc',
    );
  });
});

describe('ICE servers', () => {
  const env = {
    PRACTICE_ROOM_STUN_URLS: 'stun:stun.l.google.com:19302, stun:stun1.l.google.com:19302',
    PRACTICE_ROOM_TURN_URL: '',
    PRACTICE_ROOM_TURN_USERNAME: '',
    PRACTICE_ROOM_TURN_CREDENTIAL: '',
  };

  it('has STUN only without TURN', () => {
    expect(iceServers(env)).toEqual([
      { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
    ]);
  });

  it('adds TURN with its credentials when set', () => {
    const servers = iceServers({
      ...env,
      PRACTICE_ROOM_TURN_URL: 'turn:turn.example.com:3478',
      PRACTICE_ROOM_TURN_USERNAME: 'u',
      PRACTICE_ROOM_TURN_CREDENTIAL: 'p',
    });
    expect(servers[1]).toEqual({
      urls: ['turn:turn.example.com:3478'],
      username: 'u',
      credential: 'p',
    });
  });
});

describe('weakest topics', () => {
  it('averages graded answers by topic and keeps those under 7, weakest first', () => {
    expect(
      weakestTopics([
        { topic: 'React', score: 4 },
        { topic: 'react', score: 6 },
        { topic: 'SQL', score: 3 },
        { topic: 'Node.js', score: 9 },
        { topic: 'Docker', score: null },
      ]),
    ).toEqual([
      { topic: 'SQL', averageScore: 3, questions: 1 },
      { topic: 'React', averageScore: 5, questions: 2 },
    ]);
  });
});
