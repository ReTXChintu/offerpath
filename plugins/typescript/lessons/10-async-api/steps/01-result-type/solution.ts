type Result<T, E = string> = { ok: true; value: T } | { ok: false; error: E };

async function tryAsync<T>(fn: () => Promise<T>): Promise<Result<T>> {
  try {
    return { ok: true, value: await fn() };
  } catch (err) {
    const error = err instanceof Error ? err.message : typeof err === 'string' ? err : 'Unknown error';
    return { ok: false, error };
  }
}
