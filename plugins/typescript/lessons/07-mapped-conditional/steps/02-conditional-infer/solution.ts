type ElementOf<T> = T extends readonly (infer U)[] ? U : never;

type Unwrap<T> = T extends Promise<infer U> ? U : T;
