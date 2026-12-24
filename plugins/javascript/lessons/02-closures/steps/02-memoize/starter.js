function memoize(fn) {
  const cache = {};
  return (arg) => {
    if (cache[arg]) return cache[arg];
    cache[arg] = fn(arg);
    return cache[arg];
  };
}
