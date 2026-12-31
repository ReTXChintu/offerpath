const HOME = 'https://shop.test';

export function safeReturnTo(value) {
  if (typeof value !== 'string') return '/';
  let url;
  try {
    url = new URL(value, HOME);
  } catch {
    return '/';
  }
  if (url.origin !== HOME) return '/';
  const path = url.pathname + url.search + url.hash;
  // "/.//evil.test" has the path "//evil.test", which alone is another host.
  return path.startsWith('//') ? '/' : path;
}
