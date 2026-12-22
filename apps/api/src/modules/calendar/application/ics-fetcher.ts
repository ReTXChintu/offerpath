import { Injectable } from '@nestjs/common';

/** Google calendars with years of events are a few MB at most. */
const MAX_BYTES = 10 * 1024 * 1024;
const TIMEOUT_MS = 15_000;

export class IcsFetchError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'IcsFetchError';
  }
}

/**
 * Downloads a calendar's iCal text. A class of its own so tests can replace
 * it: no test reaches the network.
 *
 * Errors say what went wrong in plain words and never include the address,
 * which is a secret: anyone holding it can read the calendar.
 */
@Injectable()
export class IcsFetcher {
  async fetch(url: string): Promise<string> {
    let response: Response;
    try {
      response = await fetch(url, {
        redirect: 'follow',
        signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: { Accept: 'text/calendar' },
      });
    } catch {
      throw new IcsFetchError('Google Calendar did not answer. Try again in a minute.');
    }
    if (response.status === 404 || response.status === 403 || response.status === 401) {
      throw new IcsFetchError(
        'Google refused that address. It may have been reset: copy the secret address again.',
      );
    }
    if (!response.ok) {
      throw new IcsFetchError(`Google Calendar answered with an error (${response.status}).`);
    }
    const length = Number(response.headers.get('content-length') ?? 0);
    if (length > MAX_BYTES) throw new IcsFetchError('That calendar is too large to read.');
    const text = await response.text();
    if (text.length > MAX_BYTES) throw new IcsFetchError('That calendar is too large to read.');
    return text;
  }
}
