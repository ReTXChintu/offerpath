export default async function check(ctx, t) {
  const mod = loadOrFail(ctx, t, ['estimate']);
  if (!mod) return;
  const e = mod.estimate || {};
  const writes = 2e9 / 86_400;
  near(t, e.writesPerSecond, writes, 'Messages sent per second (about 23,000)', {
    hints: [
      { when: (g) => times(g, writes, 24), say: 'Divide by 86,400 seconds in a day, not 3,600.' },
      { when: (g) => times(g, writes, 86_400), say: 'That is per day. Divide by 86,400.' },
    ],
  });
  near(t, e.readsPerSecond, writes * 2, 'Reads per second (about 46,000)', {
    hints: [{ when: (g) => times(g, writes, 1), say: 'Each message is read by 2 people: reads are twice the sends.' }],
  });
  near(t, e.peakWritesPerSecond, writes * 2, 'Peak sends per second (about 46,000)', {
    hints: [{ when: (g) => times(g, writes, 1), say: 'That is the average. The peak is 2 times it.' }],
  });
  near(t, e.readWriteRatio, 2, 'Read/write ratio (2: chat is not very read-heavy)', {
    hints: [{ when: (g) => times(g, 0.5, 1), say: 'Upside down: reads divided by writes.' }],
  });
  near(t, e.storagePerYearTB, 146, 'Storage per year (about 146 TB)', {
    hints: [{ when: (g) => times(g, 146, 1 / 365), say: 'That is one day. Multiply by 365 for a year.' }],
    hint: 'Messages per day × 200 bytes × 365, then bytes to TB.',
  });
}
