type Schema<T> = { parse(input: unknown): T };
type Infer<S> = S extends Schema<infer T> ? T : never;

function string(): Schema<string> {
  return {
    parse(input) {
      if (typeof input !== 'string') throw new Error('Expected a string');
      return input;
    },
  };
}

function number(): Schema<number> {
  return {
    parse(input) {
      if (typeof input !== 'number' || Number.isNaN(input)) throw new Error('Expected a number');
      return input;
    },
  };
}

type Shape = Record<string, Schema<unknown>>;
type ObjectOf<S extends Shape> = { [K in keyof S]: Infer<S[K]> };

function object<S extends Shape>(shape: S): Schema<ObjectOf<S>> {
  return {
    parse(input) {
      if (typeof input !== 'object' || input === null || Array.isArray(input)) {
        throw new Error('Expected an object');
      }
      const source = input as Record<string, unknown>;
      const result: Record<string, unknown> = {};
      for (const key of Object.keys(shape)) {
        try {
          result[key] = shape[key].parse(source[key]);
        } catch (err) {
          throw new Error(`${key}: ${err instanceof Error ? err.message : String(err)}`);
        }
      }
      return result as ObjectOf<S>;
    },
  };
}

const userSchema = object({ name: string(), age: number() });

type User = Infer<typeof userSchema>;
