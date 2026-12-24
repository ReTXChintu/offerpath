type Schema<T> = { parse(input: unknown): T };

type Infer<S> = any;

function string(): Schema<string> {
  return { parse: (input) => input as string };
}

function number(): Schema<number> {
  return { parse: (input) => input as number };
}

function array<T>(item: Schema<T>): Schema<T[]> {
  return { parse: (input) => input as T[] };
}
