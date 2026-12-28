export default async function check(ctx, t) {
  const mod = loadOrFail(ctx, t, ['sizing']);
  if (!mod) return;
  const s = mod.sizing || {};
  const w = 100_000_000 / 2_592_000;
  near(t, s.writesPerSecond, w, 'Writes per second (about 39)', {
    hints: [{ when: (g) => times(g, w, 30), say: 'That divides a month of links by one day of seconds. A month has 30 × 86,400 seconds.' }],
  });
  near(t, s.readsPerSecond, w * 100, 'Reads per second (about 3,900)', {
    hints: [{ when: (g) => times(g, w, 1) || times(g, w, 30), say: 'Reads are 100 times the writes.' }],
  });
  near(t, s.linksIn5Years, 6e9, 'Links in 5 years (6 billion)', {
    tolerance: 0.01,
    hints: [{ when: (g) => times(g, 6e9, 1 / 12), say: 'That counts 5 months. Five years is 60 months.' }],
  });
  eq(t, s.codeLength, 6, 'Shortest code length: 6 (62⁶ ≈ 57 billion ≥ 6 billion)', s.codeLength === 5 ? '62⁵ is about 916 million: fewer than 6 billion links.' : s.codeLength === 7 ? '7 works and is a good choice for headroom, but the shortest that fits is one less: 62⁶ is about 57 billion.' : undefined);
  near(t, s.storageTB, 3, 'Storage for 5 years (about 3 TB)', {
    hints: [{ when: (g) => times(g, 3, 1000) || times(g, 3, 0.001), say: 'Check the units: 1 TB is 10¹² bytes.' }],
    hint: '6 billion links × 500 bytes, then bytes to TB.',
  });
}
