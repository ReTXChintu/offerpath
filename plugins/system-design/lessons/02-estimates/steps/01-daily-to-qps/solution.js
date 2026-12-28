// Write the maths as expressions if you like: 10_000_000 * 100 / 86_400
const dau = 10_000_000;
const writesPerDay = dau * 1;
const readsPerDay = dau * 100;
const photoKB = 300;

export const estimate = {
  writesPerSecond: writesPerDay / 86_400, // about 116
  readsPerSecond: readsPerDay / 86_400, // about 11,600
  peakReadsPerSecond: (readsPerDay / 86_400) * 3, // about 35,000
  readWriteRatio: readsPerDay / writesPerDay, // 100
  storagePerYearTB: (writesPerDay * photoKB * 365) / 1_000_000_000, // about 1,100 TB
  readBandwidthGBps: ((readsPerDay / 86_400) * photoKB) / 1_000_000, // about 3.5 GB/s
};
