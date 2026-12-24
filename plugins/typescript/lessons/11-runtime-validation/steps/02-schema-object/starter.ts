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

function object(shape: Record<string, Schema<unknown>>): Schema<Record<string, unknown>> {
  return { parse: (input) => input as Record<string, unknown> };
}

const userSchema = object({ name: string(), age: number() });

type User = Record<string, unknown>;
