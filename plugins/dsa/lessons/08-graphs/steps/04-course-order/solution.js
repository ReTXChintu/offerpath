// prereqs[i] = [course, before]: take `before` first.
function courseOrder(n, prereqs) {
  const unlocks = Array.from({ length: n }, () => []);
  const waiting = new Array(n).fill(0); // how many prerequisites are not done yet
  for (const [course, before] of prereqs) {
    unlocks[before].push(course);
    waiting[course]++;
  }
  const order = [];
  for (let c = 0; c < n; c++) if (waiting[c] === 0) order.push(c);
  // order doubles as the queue: read it from the front with an index.
  for (let i = 0; i < order.length; i++) {
    for (const next of unlocks[order[i]]) {
      waiting[next]--;
      if (waiting[next] === 0) order.push(next);
    }
  }
  return order.length === n ? order : []; // courses left over are in a cycle
}
