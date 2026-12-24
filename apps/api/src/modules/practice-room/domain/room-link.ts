import { createHash, randomBytes } from 'node:crypto';

/**
 * The join link (docs/practice-room.md): a random, unguessable token that
 * expires. Only its sha256 is stored; the token travels in the link's
 * fragment (`/room.html#<token>`), which browsers never send to a server or
 * put in a Referer.
 */

/** A link works for 3 hours after it's made, or until the room ends. */
export const LINK_TTL_MS = 3 * 60 * 60 * 1000;

/** 32 random bytes, base64url: 43 characters. */
export function newRoomToken(): string {
  return randomBytes(32).toString('base64url');
}

export function hashRoomToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

/** Whether a string can be a room token at all (checked before any lookup). */
export function looksLikeRoomToken(token: unknown): token is string {
  return typeof token === 'string' && /^[A-Za-z0-9_-]{43}$/.test(token);
}

export type LinkState = 'open' | 'expired' | 'ended';

/** Whether a guest may join through the link now. */
export function linkState(
  room: { status: 'OPEN' | 'ENDED'; tokenExpiresAt: Date },
  now: Date = new Date(),
): LinkState {
  if (room.status !== 'OPEN') return 'ended';
  return room.tokenExpiresAt.getTime() > now.getTime() ? 'open' : 'expired';
}

/**
 * Why `PRACTICE_ROOM_PUBLIC_URL` can't serve the join page, or null when it
 * can. The guest's browser gives the microphone only to a secure page:
 * HTTPS, or plain http on localhost (development).
 */
export function publicUrlProblem(value: string): string | null {
  const raw = value.trim();
  if (!raw) {
    return 'The server has no HTTPS address for the join page yet (PRACTICE_ROOM_PUBLIC_URL). Your friend’s browser only allows the microphone on an HTTPS page, so a room link can’t work until the server owner sets it up (docs/practice-room.md).';
  }
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return 'PRACTICE_ROOM_PUBLIC_URL is not a valid address.';
  }
  if (url.protocol === 'https:') return null;
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.protocol === 'http:' && local) return null;
  return 'PRACTICE_ROOM_PUBLIC_URL must be an https:// address: a browser only allows the microphone on a secure page.';
}

/** The link to send the friend. */
export function joinLink(publicUrl: string, token: string): string {
  return `${publicUrl.trim().replace(/\/+$/, '')}/room.html#${token}`;
}

export interface IceServer {
  urls: string[];
  username?: string;
  credential?: string;
}

/** STUN from the env (always), TURN when it is set. */
export function iceServers(env: {
  PRACTICE_ROOM_STUN_URLS: string;
  PRACTICE_ROOM_TURN_URL: string;
  PRACTICE_ROOM_TURN_USERNAME: string;
  PRACTICE_ROOM_TURN_CREDENTIAL: string;
}): IceServer[] {
  const stun = env.PRACTICE_ROOM_STUN_URLS.split(',')
    .map((u) => u.trim())
    .filter((u) => /^stuns?:/.test(u));
  const servers: IceServer[] = stun.length > 0 ? [{ urls: stun }] : [];
  const turn = env.PRACTICE_ROOM_TURN_URL.split(',')
    .map((u) => u.trim())
    .filter((u) => /^turns?:/.test(u));
  if (turn.length > 0) {
    servers.push({
      urls: turn,
      ...(env.PRACTICE_ROOM_TURN_USERNAME ? { username: env.PRACTICE_ROOM_TURN_USERNAME } : {}),
      ...(env.PRACTICE_ROOM_TURN_CREDENTIAL
        ? { credential: env.PRACTICE_ROOM_TURN_CREDENTIAL }
        : {}),
    });
  }
  return servers;
}
