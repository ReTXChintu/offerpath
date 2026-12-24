import { describe, it, expect, vi } from 'vitest';
import { requestPasswordReset, type ResetDeps, type User } from './src/passwordReset';

const asha: User = { id: 'u-1', email: 'asha@example.com' };

// Builds all dependencies. Each test can look at the vi.fn() calls.
function makeDeps(users: User[] = [asha]) {
  return {
    // A FAKE: a tiny working "database" in memory.
    users: { findByEmail: async (email: string) => users.find((u) => u.email === email) ?? null },
    // MOCKS: we only record the calls and check them later.
    tokens: { save: vi.fn().mockResolvedValue(undefined) },
    mailer: { send: vi.fn().mockResolvedValue(undefined) },
    // STUBS: fixed answers, so the result is predictable.
    clock: { now: () => new Date('2026-01-01T10:00:00Z') },
    randomToken: () => 'tok-123',
  } satisfies ResetDeps;
}

describe('requestPasswordReset', () => {
  it('sends one email to a known user', async () => {
    const deps = makeDeps();
    await requestPasswordReset('asha@example.com', deps);
    expect(deps.mailer.send).toHaveBeenCalledTimes(1);
  });

  // TODO: it('saves the token for the user, expiring in 1 hour', ...)
  //       expect(deps.tokens.save).toHaveBeenCalledWith({ userId: ..., token: ..., expiresAt: ... })
  // TODO: it('puts the token in the email link', ...)
  // TODO: it('does nothing and does not throw for an unknown email', ...)
});
