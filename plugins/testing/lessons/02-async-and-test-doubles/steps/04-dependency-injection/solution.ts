import { describe, it, expect, vi } from 'vitest';
import { dailyGreeting } from './src/greeting';

const at = (hour: number) => () => new Date(2026, 0, 15, hour, 0);
const getUser = async (id: string) => ({ name: id === 'u1' ? 'Asha' : 'Ravi' });

describe('dailyGreeting', () => {
  it.each([
    [9, 'Good morning, Asha!'],
    [11, 'Good morning, Asha!'],
    [12, 'Good afternoon, Asha!'],
    [16, 'Good afternoon, Asha!'],
    [17, 'Good evening, Asha!'],
    [23, 'Good evening, Asha!'],
  ])('at %i:00 says "%s"', async (hour, expected) => {
    expect(await dailyGreeting('u1', { getUser, now: at(hour) })).toBe(expected);
  });

  it('loads the user with the given id', async () => {
    const fakeGetUser = vi.fn().mockResolvedValue({ name: 'Ravi' });

    const text = await dailyGreeting('u2', { getUser: fakeGetUser, now: at(9) });

    expect(fakeGetUser).toHaveBeenCalledWith('u2');
    expect(text).toBe('Good morning, Ravi!');
  });
});

// ==== file: src/greeting.ts ====
// The dependencies come in from outside. Production passes real ones, tests pass fakes.
export interface GreetingDeps {
  getUser(id: string): Promise<{ name: string }>;
  now(): Date;
}

export async function dailyGreeting(userId: string, deps: GreetingDeps): Promise<string> {
  const user = await deps.getUser(userId);
  const hour = deps.now().getHours();
  const part = hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening';
  return `Good ${part}, ${user.name}!`;
}

// Production wiring (not used in tests):
// dailyGreeting(id, {
//   getUser: (id) => fetch(`https://api.example.com/users/${id}`).then((r) => r.json()),
//   now: () => new Date(),
// });
