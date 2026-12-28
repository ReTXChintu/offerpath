export default async function check(ctx, t) {
  const mod = loadOrFail(ctx, t, ['estimate']);
  if (!mod) return;
  const e = mod.estimate || {};
  const writes = 10_000_000 / 86_400;
  const reads = writes * 100;
  near(t, e.writesPerSecond, writes, 'Uploads per second (about 116)', {
    hints: [
      { when: (g) => times(g, writes, 24), say: 'That is per hour maths: divide by 86,400 seconds in a day, not 3,600.' },
      { when: (g) => times(g, writes, 86_400), say: 'That is the number per day. Divide by 86,400.' },
      { when: (g) => times(g, writes, 1440), say: 'Did you divide by 60 instead of 86,400?' },
    ],
  });
  near(t, e.readsPerSecond, reads, 'Views per second (about 11,600)', {
    hints: [
      { when: (g) => times(g, reads, 24), say: 'Divide by 86,400 seconds in a day, not 3,600.' },
      { when: (g) => times(g, reads, 86_400), say: 'That is per day. Divide by 86,400.' },
    ],
  });
  near(t, e.peakReadsPerSecond, reads * 3, 'Peak views per second (about 35,000)', {
    hints: [{ when: (g) => times(g, reads, 1), say: 'That is the average. The peak is 3 times the average.' }],
  });
  near(t, e.readWriteRatio, 100, 'Read/write ratio (100 reads per write)', {
    hints: [{ when: (g) => times(g, 0.01, 1), say: 'Upside down: reads divided by writes.' }],
  });
  near(t, e.storagePerYearTB, 1095, 'Storage per year (about 1,100 TB, roughly a petabyte)', {
    hints: [
      { when: (g) => times(g, 3, 1), say: 'That is one day of uploads. Multiply by 365 for a year.' },
      { when: (g) => times(g, 1095, 1000) || times(g, 1095, 0.001), say: 'Check the units: 1 TB is 1,000,000,000 KB.' },
    ],
    hint: 'Uploads per day × 300 KB × 365, then KB to TB (divide by a billion).',
  });
  near(t, e.readBandwidthGBps, reads * 300 / 1_000_000, 'Read bandwidth (about 3.5 GB per second)', {
    hints: [{ when: (g) => times(g, 3.47, 1000), say: 'That looks like MB per second. Divide by 1,000 for GB.' }],
    hint: 'Views per second × 300 KB, then KB to GB (divide by a million). That much traffic is why photos go through a CDN.',
  });
}
