import { randomId } from '../browser';

import type { RoomApi, RoomServerMessage } from './api';

/**
 * The practice room's signalling (`docs/practice-room.md`): offers, answers
 * and ICE candidates between the owner and the friend, through the API.
 * Two transports behind one interface:
 *
 * - a WebSocket to `/api/v1/practice-room/signal?ticket=…` (the friend's
 *   page, and the web app);
 * - an HTTP long poll (the desktop app, whose webview reaches the API only
 *   through its Rust side and whose CSP allows no socket to the server).
 */

export type ClientSignal = { type: 'signal'; data: unknown } | { type: 'leave' };

export interface SignalChannel {
  send(message: ClientSignal): void;
  /** Closes it from this side; `onClose` isn't called. */
  close(): void;
}

export interface SignalHandlers {
  onMessage(message: RoomServerMessage): void;
  /** The server closed it, or the network dropped. */
  onClose(info: { code: number; reason: string }): void;
}

export type SignalConnector = (handlers: SignalHandlers) => Promise<SignalChannel>;

/** Close codes from the API's gateway. */
export const SIGNAL_CLOSE = {
  badTicket: 4401,
  replaced: 4409,
  full: 4410,
  ended: 4000,
} as const;

/** `ws(s)://<api origin><path>?ticket=<t>`: http becomes ws, https wss. */
export function signalSocketUrl(apiOrigin: string, path: string, ticket: string): string {
  const url = new URL(path, apiOrigin);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  url.search = `?ticket=${encodeURIComponent(ticket)}`;
  return url.toString();
}

function parse(data: unknown): RoomServerMessage | null {
  if (typeof data !== 'string') return null;
  try {
    const m = JSON.parse(data) as RoomServerMessage;
    return m && typeof m.type === 'string' ? m : null;
  } catch {
    return null;
  }
}

/** A `SignalConnector` over the browser's WebSocket. */
export function webSocketSignal(
  url: string,
  Socket: typeof WebSocket = WebSocket,
): SignalConnector {
  return (handlers) =>
    new Promise((resolve, reject) => {
      let socket: WebSocket;
      try {
        socket = new Socket(url);
      } catch (error) {
        reject(error instanceof Error ? error : new Error(String(error)));
        return;
      }
      let open = false;
      let closedHere = false;
      const timer = setTimeout(() => {
        if (open) return;
        socket.close();
        reject(new Error('The Offerpath server took too long to answer.'));
      }, 15_000);
      socket.onopen = () => {
        open = true;
        clearTimeout(timer);
        resolve({
          send: (message) => {
            if (socket.readyState === Socket.OPEN) socket.send(JSON.stringify(message));
          },
          close: () => {
            closedHere = true;
            socket.close(1000);
          },
        });
      };
      socket.onmessage = (event: MessageEvent) => {
        const message = parse(event.data);
        if (message) handlers.onMessage(message);
      };
      socket.onclose = (event: CloseEvent) => {
        clearTimeout(timer);
        if (!open) {
          reject(new Error(event.reason || 'Could not reach the room.'));
          return;
        }
        if (!closedHere) handlers.onClose({ code: event.code, reason: event.reason });
      };
    });
}

/**
 * A `SignalConnector` over HTTP: a long poll for what arrives, a POST for
 * what goes out. Each page that opens the room is one connection (its own
 * id); a newer one replaces it.
 */
export function pollingSignal(
  api: RoomApi,
  roomId: string,
  options: { connectionId?: string; waitMs?: number; retryMs?: number } = {},
): SignalConnector {
  const connectionId = options.connectionId ?? randomId();
  const waitMs = options.waitMs ?? 20_000;
  const retryMs = options.retryMs ?? 1_500;

  return async (handlers) => {
    let stopped = false;
    const controller = new AbortController();
    // The first poll attaches this connection: it must work before we say "connected".
    const first = await api.poll(roomId, { connectionId, after: 0, waitMs: 0 });
    let cursor = first.cursor;

    const finish = (info: { code: number; reason: string }) => {
      if (stopped) return;
      stopped = true;
      controller.abort();
      handlers.onClose(info);
    };

    const deliver = (messages: RoomServerMessage[]) => {
      for (const m of messages) {
        if (stopped) return;
        handlers.onMessage(m);
        if (m.type === 'ended') finish({ code: SIGNAL_CLOSE.ended, reason: 'ended' });
        if (m.type === 'replaced') finish({ code: SIGNAL_CLOSE.replaced, reason: 'replaced' });
      }
    };

    void (async () => {
      deliver(first.messages);
      if (first.closed) finish({ code: SIGNAL_CLOSE.ended, reason: 'closed' });
      let failures = 0;
      while (!stopped) {
        try {
          const reply = await api.poll(
            roomId,
            { connectionId, after: cursor, waitMs },
            controller.signal,
          );
          failures = 0;
          cursor = reply.cursor;
          deliver(reply.messages);
          if (reply.closed) finish({ code: SIGNAL_CLOSE.ended, reason: 'closed' });
        } catch {
          if (stopped) return;
          failures += 1;
          // A long outage is a dropped connection: the page reconnects.
          if (failures >= 5) {
            finish({ code: 1006, reason: 'The connection to the server dropped.' });
            return;
          }
          await new Promise((r) => setTimeout(r, retryMs * failures));
        }
      }
    })();

    return {
      send: (message) => {
        if (stopped) return;
        void api
          .send(roomId, { connectionId, message })
          .then((r) => {
            if (!r.delivered) finish({ code: SIGNAL_CLOSE.replaced, reason: 'replaced' });
          })
          .catch(() => {
            // The poll loop notices a dead server; a lost candidate is retried by ICE.
          });
      },
      close: () => {
        if (stopped) return;
        stopped = true;
        controller.abort();
        void api.send(roomId, { connectionId, message: { type: 'leave' } }).catch(() => {});
      },
    };
  };
}
