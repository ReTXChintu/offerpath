// Given: a 32-bit hash (FNV-1a with a final mix). Don't change it.
function hash(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

function createRing(nodes, vnodes = 100) {
  let points = [];

  function place(node) {
    for (let i = 0; i < vnodes; i++) points.push({ at: hash(`${node}#${i}`), node });
    points.sort((a, b) => a.at - b.at);
  }

  function nodeFor(key) {
    if (!points.length) return undefined;
    const h = hash(key);
    let lo = 0;
    let hi = points.length; // first point with at >= h
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (points[mid].at < h) lo = mid + 1;
      else hi = mid;
    }
    return points[lo === points.length ? 0 : lo].node;
  }

  for (const node of nodes) place(node);
  return {
    nodeFor,
    add: (node) => place(node),
    remove: (node) => { points = points.filter((p) => p.node !== node); },
  };
}
