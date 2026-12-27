function freeTime(plans, from, to) {
  const gaps = [];
  let at = from;
  let left = plans.slice();
  while (at < to) {
    const now = left.filter((p) => p[0] <= at && p[1] > at);
    if (now.length) { at = Math.max(...now.map((p) => p[1])); continue; }
    left = left.filter((p) => p[1] > at);
    let next = to;
    for (const p of left) if (p[0] > at && p[0] < next) next = p[0];
    gaps.push([at, next]);
    at = next;
  }
  return gaps;
}
