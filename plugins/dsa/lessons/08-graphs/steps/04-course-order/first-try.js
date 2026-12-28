// prereqs[i] = [course, before]: take `before` first.
function courseOrder(n, prereqs) {
  const needs = Array.from({ length: n }, () => []);
  for (const [course, before] of prereqs) needs[course].push(before);
  const taken = new Array(n).fill(false);
  const order = [];
  while (order.length < n) {
    let found = -1;
    for (let c = 0; c < n; c++) {
      if (!taken[c] && needs[c].every((b) => taken[b])) {
        found = c;
        break;
      }
    }
    if (found < 0) return [];
    taken[found] = true;
    order.push(found);
  }
  return order;
}
