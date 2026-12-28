const sendsPerDay = 50_000_000 * 40; // 2 billion
const writes = sendsPerDay / 86_400; // about 23,000

export const estimate = {
  writesPerSecond: writes,
  readsPerSecond: writes * 2, // about 46,000
  peakWritesPerSecond: writes * 2, // about 46,000
  readWriteRatio: 2,
  storagePerYearTB: (sendsPerDay * 200 * 365) / 1e12, // about 146 TB
};
