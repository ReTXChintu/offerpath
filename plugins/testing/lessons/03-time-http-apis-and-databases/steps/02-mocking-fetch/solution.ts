import { describe, it, expect, vi, afterEach } from 'vitest';
import { getTemperature } from './src/weather';

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function mockFetch(response: Response) {
  const fetchMock = vi.fn().mockResolvedValue(response);
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('getTemperature', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('returns the temperature from the API', async () => {
    mockFetch(jsonResponse({ temp_c: 30 }));
    expect(await getTemperature('Pune')).toBe(30);
  });

  it('rounds the temperature', async () => {
    mockFetch(jsonResponse({ temp_c: 21.6 }));
    expect(await getTemperature('Pune')).toBe(22);
  });

  it('URL-encodes the city name', async () => {
    const fetchMock = mockFetch(jsonResponse({ temp_c: 25 }));
    await getTemperature('New Delhi');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith('https://api.weather.test/v1/current?city=New%20Delhi');
  });

  it('throws "Unknown city" on 404', async () => {
    mockFetch(jsonResponse({ error: 'not found' }, 404));
    await expect(getTemperature('Atlantis')).rejects.toThrow('Unknown city: Atlantis');
  });

  it('throws a service error on 500', async () => {
    mockFetch(jsonResponse({ error: 'oops' }, 500));
    await expect(getTemperature('Pune')).rejects.toThrow('Weather service error: 500');
  });
});
