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
  let list = [...nodes];
  return {
    nodeFor: (key) => list[hash(key) % list.length],
    add: (node) => { list.push(node); },
    remove: (node) => { list = list.filter((n) => n !== node); },
  };
}
