import { describe, it, expect } from 'vitest';
import { dailyGreeting } from './src/greeting';

// Step 1: refactor src/greeting.ts (the second editor tab) so it takes `deps`.
// Step 2: write tests with FAKE deps. No network, no real clock.

// A fake clock: a function that returns the time you want.
const at = (hour: number) => () => new Date(2026, 0, 15, hour, 0);

// A fake user source.
const getUser = async (id: string) => ({ name: id === 'u1' ? 'Asha' : 'Ravi' });

describe('dailyGreeting', () => {
  it.todo('says Good morning at 9:00');
  // TODO: const text = await dailyGreeting('u1', { getUser, now: at(9) });
  //       expect(text).toBe('Good morning, Asha!');
  // TODO: test the borders: 11 -> morning, 12 -> afternoon, 16 -> afternoon, 17 -> evening
});

// ==== file: src/greeting.ts ====
// HARD TO TEST: this function reaches out to the network and to the clock by itself.
// A test cannot control what fetch returns or what time it is.
//
// TODO: refactor it to this signature (keep the export name):
//   dailyGreeting(userId: string, deps: { getUser(id: string): Promise<{ name: string }>; now(): Date }): Promise<string>
export async function dailyGreeting(userId: string): Promise<string> {
  const res = await fetch(`https://api.example.com/users/${userId}`);
  const user = await res.json();
  const hour = new Date().getHours();
  const part = hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening';
  return `Good ${part}, ${user.name}!`;
}
