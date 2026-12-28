const photosPerDay = 500 * 1_000;
const busySeconds = 8 * 3_600;
const perSecond = photosPerDay / busySeconds; // about 17.4

export const growth = {
  photosPerDay, // 500,000
  storagePerDayTB: (photosPerDay * 3) / 1_000_000, // 1.5 TB
  photosPerSecondBusy: perSecond,
  matchWorkers: Math.ceil((perSecond * 0.6) / 0.7), // 15
};
