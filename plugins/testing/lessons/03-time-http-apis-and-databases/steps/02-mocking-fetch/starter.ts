import { describe, it, expect, vi, afterEach } from 'vitest';
import { getTemperature } from './src/weather';

// Helper: build a fake fetch Response with a JSON body.
function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('getTemperature', () => {
  afterEach(() => {
    vi.unstubAllGlobals(); // put the real fetch back
  });

  it('returns the temperature from the API', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ temp_c: 30 }));
    vi.stubGlobal('fetch', fetchMock);

    expect(await getTemperature('Pune')).toBe(30);
  });

  // TODO: it('rounds the temperature', ...)            21.6 -> 22
  // TODO: it('URL-encodes the city name', ...)         check the URL fetch was called with
  // TODO: it('throws "Unknown city" on 404', ...)
  // TODO: it('throws a service error on 500', ...)
});
