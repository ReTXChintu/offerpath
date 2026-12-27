function settle(expenses) {
  const out = [];
  const net = {};
  for (const e of expenses) {
    for (const w of e.among) if (w !== e.by) {
      const k = w + '>' + e.by;
      const r = e.by + '>' + w;
      net[k] = (net[k] ?? 0) + e.amount / e.among.length;
      net[r] = (net[r] ?? 0) - e.amount / e.among.length;
    }
  }
  for (const k in net) if (net[k] > 0) { const [from, to] = k.split('>'); out.push({ from, to, amount: net[k] }); }
  return out;
}
