type Schema<T> = { parse(input: unknown): T };
type Infer<S> = S extends Schema<infer T> ? T : never;
type Result<T, E = string> = { ok: true; value: T } | { ok: false; error: E };

const string = (): Schema<string> => ({
  parse(input) {
    if (typeof input !== 'string') throw new Error('Expected a string');
    return input;
  },
});
const number = (): Schema<number> => ({
  parse(input) {
    if (typeof input !== 'number' || Number.isNaN(input)) throw new Error('Expected a number');
    return input;
  },
});
function object<S extends Record<string, Schema<unknown>>>(shape: S): Schema<{ [K in keyof S]: Infer<S[K]> }> {
  return {
    parse(input) {
      if (typeof input !== 'object' || input === null || Array.isArray(input)) throw new Error('Expected an object');
      const source = input as Record<string, unknown>;
      const out: Record<string, unknown> = {};
      for (const key of Object.keys(shape)) {
        try {
          out[key] = shape[key].parse(source[key]);
        } catch (err) {
          throw new Error(`${key}: ${err instanceof Error ? err.message : String(err)}`);
        }
      }
      return out as { [K in keyof S]: Infer<S[K]> };
    },
  };
}

type FetchJson = (url: string) => Promise<unknown>;

function createClient(fetchJson: FetchJson) {
  return {
    async get(url: string, schema: Schema<unknown>): Promise<any> {
      return fetchJson(url);
    },
  };
}
