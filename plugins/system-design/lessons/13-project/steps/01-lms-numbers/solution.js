const dailyActive = 20_000 * 0.3; // 6,000
const minutesPerDay = dailyActive * 2 * 10; // 120,000
const concurrentViewers = minutesPerDay / (4 * 60); // 500

export const lms = {
  dailyActive,
  minutesPerDay,
  concurrentViewers,
  bandwidthMbps: concurrentViewers * 2, // 1,000 Mbps = 1 Gbps
};
