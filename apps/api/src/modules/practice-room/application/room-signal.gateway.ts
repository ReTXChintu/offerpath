import type { IncomingMessage, Server } from 'node:http';
import type { Duplex } from 'node:stream';

import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { WebSocketServer, type RawData, type WebSocket } from 'ws';

import type { AppConfig } from '@offerpath/config';

import { APP_CONFIG } from '../../../infrastructure/config/config.module.js';

import {
  MAX_SIGNAL_BYTES,
  MailboxTransport,
  RoomFullError,
  RoomRelay,
  type RoomServerMessage,
  type RoomTransport,
} from './room-relay.js';

/** Close codes the room pages act on. */
export const ROOM_CLOSE_BAD_TICKET = 4401;
export const ROOM_CLOSE_REPLACED = 4409;
export const ROOM_CLOSE_FULL = 4410;
export const ROOM_CLOSE_ENDED = 4000;

/** A polling owner who hasn't asked for 35 s has left. */
const POLL_STALE_MS = 35_000;

/**
 * The practice room's own small WebSocket gateway, next to the device hub
 * (docs/practice-room.md): `ws(s)://<api>/api/v1/practice-room/signal?ticket=<t>`.
 * The hub authenticates devices by their device token; a room's guest has
 * no account and the web app has no device token, so each connection here
 * opens with a one-time ticket from `POST /practice-rooms/:id/signal-ticket`
 * (the owner) or `POST /practice-room-guest/join` (the guest).
 *
 * It also keeps the owners who poll over HTTP (the desktop) in the same
 * relay, so either side can use either transport.
 */
@Injectable()
export class RoomSignalGateway implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(RoomSignalGateway.name);
  readonly relay = new RoomRelay();
  private readonly server = new WebSocketServer({ noServer: true, maxPayload: MAX_SIGNAL_BYTES });
  private readonly sockets = new Map<WebSocket, { alive: boolean }>();
  /** Polling owners' mailboxes, by room. */
  private readonly mailboxes = new Map<string, MailboxTransport>();
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly adapterHost: HttpAdapterHost,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  get path(): string {
    return `/${this.config.env.API_GLOBAL_PREFIX}/v1/practice-room/signal`;
  }

  onApplicationBootstrap(): void {
    const http = this.adapterHost.httpAdapter?.getHttpServer() as Server | undefined;
    if (!http) return;
    http.on('upgrade', (request: IncomingMessage, socket: Duplex, head: Buffer) => {
      this.onUpgrade(request, socket, head);
    });
    this.timer = setInterval(() => this.tick(), 10_000);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
    for (const socket of this.sockets.keys()) socket.close(1001, 'Server restarting');
    this.server.close();
  }

  private onUpgrade(request: IncomingMessage, socket: Duplex, head: Buffer): void {
    const url = new URL(request.url ?? '/', 'http://localhost');
    if (url.pathname !== this.path) return; // The device hub's, or nobody's.
    const ticket = this.relay.redeemTicket(url.searchParams.get('ticket'));
    this.server.handleUpgrade(request, socket, head, (ws) => {
      if (!ticket) {
        ws.close(ROOM_CLOSE_BAD_TICKET, 'This link has expired. Open the room again.');
        return;
      }
      const transport = socketTransport(ws);
      try {
        this.relay.attach(
          ticket.roomId,
          { role: ticket.role, participantId: ticket.participantId, name: ticket.name },
          transport,
        );
      } catch (error) {
        if (error instanceof RoomFullError) ws.close(ROOM_CLOSE_FULL, error.message);
        else ws.close(1011, 'Could not join the room');
        return;
      }
      if (ticket.role === 'owner') this.dropMailbox(ticket.roomId);
      const state = { alive: true };
      this.sockets.set(ws, state);
      ws.on('pong', () => {
        state.alive = true;
      });
      ws.on('message', (raw: RawData) => {
        state.alive = true;
        this.relay.receive(ticket.roomId, transport, raw.toString());
      });
      const gone = () => {
        this.sockets.delete(ws);
        this.relay.detach(ticket.roomId, transport);
      };
      ws.on('close', gone);
      ws.on('error', gone);
      this.logger.log(`practice room ${ticket.roomId}: ${ticket.role} connected`);
    });
  }

  // -- Polling owners (HTTP) -----------------------------------------------------

  /**
   * The owner's long poll. A new `connectionId` (a page that opened the room
   * now) attaches a new mailbox, replacing any older connection of theirs.
   */
  async poll(
    roomId: string,
    name: string,
    connectionId: string,
    after: number,
    waitMs: number,
  ): Promise<{ messages: RoomServerMessage[]; cursor: number; closed: boolean }> {
    let mailbox = this.mailboxes.get(roomId);
    if (!mailbox || mailbox.connectionId !== connectionId || mailbox.closed) {
      mailbox = new MailboxTransport(connectionId);
      this.mailboxes.set(roomId, mailbox);
      this.relay.attach(roomId, { role: 'owner', participantId: 'owner', name }, mailbox);
    }
    return mailbox.poll(after, waitMs);
  }

  /** A message from the polling owner. False when that connection isn't the room's now. */
  sendFromMailbox(roomId: string, connectionId: string, raw: string): boolean {
    const mailbox = this.mailboxes.get(roomId);
    if (!mailbox || mailbox.connectionId !== connectionId || mailbox.closed) return false;
    this.relay.receive(roomId, mailbox, raw);
    if (mailbox.closed) this.mailboxes.delete(roomId);
    return true;
  }

  /** The room ended or was deleted. */
  endRoom(roomId: string): void {
    this.relay.endRoom(roomId);
    this.mailboxes.delete(roomId);
  }

  private dropMailbox(roomId: string): void {
    const mailbox = this.mailboxes.get(roomId);
    if (!mailbox) return;
    this.mailboxes.delete(roomId);
    mailbox.close();
  }

  private tick(): void {
    // Sockets: a dropped laptop never sends a close frame. Browsers answer
    // pings by themselves, so one unanswered in 10 s means it's gone.
    for (const [socket, state] of this.sockets) {
      if (!state.alive) {
        socket.terminate();
        continue;
      }
      state.alive = false;
      socket.ping();
    }
    // Polling owners who stopped asking have left.
    const now = Date.now();
    for (const [roomId, mailbox] of this.mailboxes) {
      if (now - mailbox.lastPollAt < POLL_STALE_MS) continue;
      this.mailboxes.delete(roomId);
      this.relay.detach(roomId, mailbox);
      mailbox.close();
    }
  }
}

function socketTransport(ws: WebSocket): RoomTransport {
  return {
    send(message) {
      if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(message));
    },
    close(reason) {
      const code =
        reason === 'ended'
          ? ROOM_CLOSE_ENDED
          : reason === 'replaced'
            ? ROOM_CLOSE_REPLACED
            : reason === 'full'
              ? ROOM_CLOSE_FULL
              : 1000;
      if (ws.readyState === ws.OPEN || ws.readyState === ws.CONNECTING) ws.close(code, reason);
    },
  };
}
