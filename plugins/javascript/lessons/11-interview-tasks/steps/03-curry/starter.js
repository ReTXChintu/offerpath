function curry(fn) {
  return (a) => (b) => (c) => fn(a, b, c);
}
