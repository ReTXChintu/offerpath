function fewestBuses(buses, from, to) {
  if (from === to) return 0;
  const been = new Set([from]);
  let here = [from];
  for (let n = 1; here.length; n++) {
    const next = [];
    for (const place of here) {
      for (const [a, b] of buses) {
        const other = a === place ? b : b === place ? a : null;
        if (other === null || been.has(other)) continue;
        if (other === to) return n;
        been.add(other);
        next.push(other);
      }
    }
    here = next;
  }
  return -1;
}
