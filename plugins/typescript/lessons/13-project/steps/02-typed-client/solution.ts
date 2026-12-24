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

const messageOf = (err: unknown): string => (err instanceof Error ? err.message : String(err));

function createClient(fetchJson: FetchJson) {
  return {
    async get<S extends Schema<unknown>>(url: string, schema: S): Promise<Result<Infer<S>>> {
      let body: unknown;
      try {
        body = await fetchJson(url);
      } catch (err) {
        return { ok: false, error: `Network error: ${messageOf(err)}` };
      }
      try {
        return { ok: true, value: schema.parse(body) as Infer<S> };
      } catch (err) {
        return { ok: false, error: `Invalid response: ${messageOf(err)}` };
      }
    },
  };
}
