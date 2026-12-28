const OPTIONS = ['load-balancer', 'cache', 'cdn', 'queue', 'search-index', 'object-storage', 'read-replica'];

export default async function check(ctx, t) {
  const mod = loadOrFail(ctx, t, ['choices']);
  if (!mod) return;
  const c = mod.choices || {};
  const get = (k) => c[k] || {};

  pick(t, get('profileReads').pick, 'cache', 'profileReads: a cache', {
    'read-replica': 'A replica helps, but it is still a database reading from disk. The same profiles read again and again belong in memory.',
  }, OPTIONS);
  why(t, get('profileReads').why, [['memory', 'ram', 'fast', 'hit', 'skip', 'database', 'db', 'load', 'redis']], 'profileReads: the reason', ['memory or fewer database reads']);

  pick(t, get('welcomeEmail').pick, 'queue', 'welcomeEmail: a queue', {
    cache: 'A cache stores data for fast reads; it does not run work later. This need is slow work in the background, with retries.',
  }, OPTIONS);
  why(t, get('welcomeEmail').why, [['background', 'later', 'async', 'worker', 'retry', 'retries', 'not wait', "doesn't wait", 'does not wait', 'decouple']], 'welcomeEmail: the reason', ['in the background or later, with retries']);

  pick(t, get('deadServer').pick, 'load-balancer', 'deadServer: a load balancer', {}, OPTIONS);
  why(t, get('deadServer').why, [['health', 'dead', 'down', 'spread', 'distribut', 'balance', 'fail', 'remove']], 'deadServer: the reason', ['spreads traffic and health checks']);

  pick(t, get('photosWorldwide').pick, 'cdn', 'photosWorldwide: a CDN', {
    'object-storage': 'Object storage keeps the files, but in one region. The problem here is distance: copies near the users.',
  }, OPTIONS);
  why(t, get('photosWorldwide').why, [['edge', 'close', 'near', 'nearby', 'location', 'region', 'country', 'countries', 'distance', 'latency', 'pop']], 'photosWorldwide: the reason', ['copies close to the users']);

  pick(t, get('searchPosts').pick, 'search-index', 'searchPosts: a search index', {
    'read-replica': 'A replica takes load off the primary, but a database LIKE query does not rank results or forgive typos.',
  }, OPTIONS);
  why(t, get('searchPosts').why, [['index', 'full-text', 'full text', 'typo', 'fuzzy', 'inverted', 'relevance', 'rank', 'elasticsearch', 'opensearch']], 'searchPosts: the reason', ['full-text index, typos or ranking']);
}
