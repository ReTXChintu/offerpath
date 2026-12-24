import { describe, it, expect, vi } from 'vitest';
import { requestPasswordReset, type ResetDeps, type User } from './src/passwordReset';

const asha: User = { id: 'u-1', email: 'asha@example.com' };

function makeDeps(users: User[] = [asha]) {
  return {
    users: { findByEmail: async (email: string) => users.find((u) => u.email === email) ?? null },
    tokens: { save: vi.fn().mockResolvedValue(undefined) },
    mailer: { send: vi.fn().mockResolvedValue(undefined) },
    clock: { now: () => new Date('2026-01-01T10:00:00Z') },
    randomToken: () => 'tok-123',
  } satisfies ResetDeps;
}

describe('requestPasswordReset', () => {
  it('saves the token for the user, expiring in 1 hour', async () => {
    const deps = makeDeps();
    await requestPasswordReset('asha@example.com', deps);
    expect(deps.tokens.save).toHaveBeenCalledWith({
      userId: 'u-1',
      token: 'tok-123',
      expiresAt: new Date('2026-01-01T11:00:00Z'),
    });
  });

  it('emails the user a link that contains the token', async () => {
    const deps = makeDeps();
    await requestPasswordReset('asha@example.com', deps);
    expect(deps.mailer.send).toHaveBeenCalledTimes(1);
    expect(deps.mailer.send).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'asha@example.com',
        text: expect.stringContaining('https://app.test/reset?token=tok-123'),
      }),
    );
  });

  it('finds the user even with spaces and capital letters', async () => {
    const deps = makeDeps();
    await requestPasswordReset('  Asha@Example.com ', deps);
    expect(deps.mailer.send).toHaveBeenCalledTimes(1);
  });

  it('does nothing and does not throw for an unknown email', async () => {
    const deps = makeDeps();
    await expect(requestPasswordReset('nobody@example.com', deps)).resolves.toBeUndefined();
    expect(deps.tokens.save).not.toHaveBeenCalled();
    expect(deps.mailer.send).not.toHaveBeenCalled();
  });
});
