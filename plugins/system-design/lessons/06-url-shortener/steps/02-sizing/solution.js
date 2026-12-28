const perMonth = 100_000_000;
const secondsPerMonth = 30 * 86_400;
const links = perMonth * 12 * 5; // 6 billion

export const sizing = {
  writesPerSecond: perMonth / secondsPerMonth, // about 39
  readsPerSecond: (perMonth / secondsPerMonth) * 100, // about 3,900
  linksIn5Years: links,
  codeLength: 6, // 62^5 ≈ 0.9 billion is too few; 62^6 ≈ 57 billion is enough
  storageTB: (links * 500) / 1e12, // 3 TB
};
