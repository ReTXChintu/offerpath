export function partitionKeyOf(reading) {
  return reading.at.slice(0, 10);
}

export function keysFor(deviceId, day) {
  return [day];
}
