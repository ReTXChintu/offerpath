import type { NodeHost } from '@offerpath/playgrounds';
import type { ProblemDetails } from '@offerpath/types';

import type { CallAudioCapture } from './practice-call/audio';

/**
 * The learning pages' transport: a small fetch wrapper over the Offerpath
 * API, built by the host. The web app hands it the signed-in user's access
 * token (and a refresh); the desktop hands it its device token. The pages
 * never read a token or a base URL themselves.
 *
 * Errors always arrive as RFC 9457 problem documents, so `ApiError` carries
 * the `type` and callers can branch on the failure mode instead of matching
 * on a message that is free to change.
 */

export class ApiError extends Error {
  constructor(
    public readonly problem: ProblemDetails,
    /** The response body as it came, when it was not problem details (e.g. the desktop relay's `{ error }`). */
    public readonly body: unknown = null,
  ) {
    super(problem.detail ?? problem.title);
    this.name = 'ApiError';
  }

  get status(): number {
    return this.problem.status;
  }

  /** `exercise-locked`, `assistance-gated`, `ai-unavailable`, … */
  get kind(): string {
    return this.problem.type.split(/[/:]/).pop() ?? 'error';
  }

  /** Field errors from a validation failure, if any. */
  get fieldErrors(): Record<string, string[]> {
    return this.problem.errors ?? {};
  }
}

/** Whether a failure means "the desktop that runs AI is offline", not a real error. */
export function isAiUnavailable(error: unknown): boolean {
  return error instanceof ApiError && error.kind === 'ai-unavailable';
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  idempotencyKey?: string;
  signal?: AbortSignal;
  /**
   * Lets the request outlive the page that started it: ending a learning
   * session while navigating away. `sendBeacon` cannot carry the
   * Authorization header.
   */
  keepalive?: boolean;
}

export interface DownloadOptions {
  /** Bytes so far, and the total when the server said it. */
  onProgress?: (received: number, total: number | null) => void;
  signal?: AbortSignal;
}

/** How the learning pages reach the API. */
export interface LearnClient {
  request<T>(path: string, options?: RequestOptions): Promise<T>;
  /**
   * A file's bytes from the API (a GET), for the live-practice speaker model.
   * Optional: a client without it can't set up the voice.
   */
  download?(path: string, options?: DownloadOptions): Promise<ArrayBuffer>;
  /**
   * Starts the operating system's voice typing in the focused text field
   * (Windows: Win+H). Optional: the web app uses the browser's speech
   * recognition instead, when it has one.
   */
  voiceTyping?(): Promise<void>;
  /**
   * Both sides of a call (system audio and the microphone), for practice
   * call (docs/practice-call.md). Only the desktop has it.
   */
  callAudio?: CallAudioCapture;
  /**
   * The API's origin (`https://host`), for the practice room's signalling
   * WebSocket. Optional: a client without it (the desktop, whose webview
   * reaches the API only through Rust) signals over HTTP instead.
   */
  apiOrigin?(): string;
  /**
   * Learn's Node helper (docs/learn.md, "The Node helper"): installs Node
   * plugins (REST, Testing, ORM) on this computer and runs their checks.
   * Only the desktop has it; on the web those lessons are for reading.
   */
  playgrounds?: NodeHost;
}

export interface FetchClientOptions {
  /** The API's base, e.g. `http://localhost:50005/api/v1` or `/api/v1`. */
  baseUrl: string | (() => string);
  /** The bearer token for the next request: an access token or a device token. */
  getToken: () => string | null | Promise<string | null>;
  /**
   * Called once on a 401; resolves true when it obtained a new token, and
   * the request is retried once. Absent for device tokens, which don't expire.
   */
  refresh?: () => Promise<boolean>;
  /** Called when a 401 could not be recovered (signed out or revoked). */
  onUnauthorized?: () => void;
  fetch?: typeof fetch;
}

/** A `LearnClient` over `fetch`. Also used by the web app for its own calls. */
export function createFetchClient(options: FetchClientOptions): LearnClient {
  const doFetch = options.fetch ?? ((...args: Parameters<typeof fetch>) => fetch(...args));
  const base = () =>
    (typeof options.baseUrl === 'function' ? options.baseUrl() : options.baseUrl).replace(
      /\/+$/,
      '',
    );

  async function send<T>(path: string, req: RequestOptions, isRetry: boolean): Promise<T> {
    const { method = 'GET', body, idempotencyKey, signal, keepalive } = req;
    const headers: Record<string, string> = {};
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;
    const token = await options.getToken();
    if (token) headers.Authorization = `Bearer ${token}`;

    let response: Response;
    try {
      response = await doFetch(`${base()}${path}`, {
        method,
        headers,
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
        ...(signal ? { signal } : {}),
        ...(keepalive ? { keepalive: true } : {}),
      });
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') throw error;
      throw new ApiError({
        type: 'urn:offerpath:error:network',
        title: 'Cannot reach the server',
        status: 0,
        detail: 'Cannot reach the Offerpath server. Check your connection and try again.',
      });
    }

    // One transparent refresh attempt. Without the isRetry guard an expired
    // refresh token would spin forever.
    if (response.status === 401) {
      if (!isRetry && options.refresh && (await options.refresh())) {
        return send<T>(path, req, true);
      }
      options.onUnauthorized?.();
    }

    if (response.status === 204) return undefined as T;

    const text = await response.text().catch(() => '');
    let payload: unknown = null;
    if (text) {
      try {
        payload = JSON.parse(text);
      } catch {
        payload = null;
      }
    }

    if (!response.ok) {
      throw new ApiError(
        isProblemDetails(payload)
          ? payload
          : {
              type: 'urn:offerpath:error:unknown',
              title: 'Request failed',
              status: response.status,
            },
        payload,
      );
    }

    // An empty 200 (e.g. "no roadmap yet") reads as null.
    return payload as T;
  }

  async function download(path: string, opts: DownloadOptions = {}): Promise<ArrayBuffer> {
    const token = await options.getToken();
    let response: Response;
    try {
      response = await doFetch(`${base()}${path}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        ...(opts.signal ? { signal: opts.signal } : {}),
      });
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') throw error;
      throw new ApiError({
        type: 'urn:offerpath:error:network',
        title: 'Cannot reach the server',
        status: 0,
        detail: 'Cannot reach the Offerpath server. Check your connection and try again.',
      });
    }
    if (!response.ok) {
      const payload: unknown = await response.json().catch(() => null);
      throw new ApiError(
        isProblemDetails(payload)
          ? payload
          : {
              type: 'urn:offerpath:error:unknown',
              title: 'Download failed',
              status: response.status,
            },
        payload,
      );
    }
    const length = Number(response.headers.get('Content-Length'));
    const total = Number.isFinite(length) && length > 0 ? length : null;
    if (!response.body) {
      const buffer = await response.arrayBuffer();
      opts.onProgress?.(buffer.byteLength, total);
      return buffer;
    }
    const reader = response.body.getReader();
    const parts: Uint8Array[] = [];
    let received = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value);
      received += value.byteLength;
      opts.onProgress?.(received, total);
    }
    const out = new Uint8Array(received);
    let offset = 0;
    for (const part of parts) {
      out.set(part, offset);
      offset += part.byteLength;
    }
    return out.buffer;
  }

  const apiOrigin = (): string =>
    new URL(base(), typeof window !== 'undefined' ? window.location.href : 'http://localhost/')
      .origin;

  return { request: (path, req = {}) => send(path, req, false), download, apiOrigin };
}

function isProblemDetails(value: unknown): value is ProblemDetails {
  return typeof value === 'object' && value !== null && 'title' in value && 'status' in value;
}
