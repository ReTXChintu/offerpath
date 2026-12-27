function fewestBuses(buses, from, to) {
  if (from === to) return 0;
  const near = new Map();
  const link = (a, b) => {
    if (!near.has(a)) near.set(a, []);
    near.get(a).push(b);
  };
  for (const [a, b] of buses) {
    link(a, b);
    link(b, a);
  }
  const been = new Set([from]);
  let here = [from];
  for (let taken = 1; here.length; taken++) {
    const next = [];
    for (const place of here) {
      for (const other of near.get(place) ?? []) {
        if (been.has(other)) continue;
        if (other === to) return taken;
        been.add(other);
        next.push(other);
      }
    }
    here = next;
  }
  return -1;
}
