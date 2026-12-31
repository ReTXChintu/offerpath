// 6,000 writes × 5.5 RU = 33,000 RU a second: at least 4 buckets, and some room.
const BUCKETS = 6;

function hash(text) {
  let h = 0;
  for (const char of text) h = (h * 31 + char.charCodeAt(0)) >>> 0;
  return h;
}

const keyOf = (deviceId, day, bucket) => `${deviceId}:${day}:${bucket}`;

export function partitionKeyOf(reading) {
  return keyOf(reading.deviceId, reading.at.slice(0, 10), hash(reading.id) % BUCKETS);
}

export function keysFor(deviceId, day) {
  return Array.from({ length: BUCKETS }, (_, bucket) => keyOf(deviceId, day, bucket));
}
