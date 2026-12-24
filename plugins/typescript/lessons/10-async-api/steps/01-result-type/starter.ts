type Result<T, E = string> = any;

async function tryAsync<T>(fn: () => Promise<T>): Promise<Result<T>> {
  const value = await fn();
  return value;
}
