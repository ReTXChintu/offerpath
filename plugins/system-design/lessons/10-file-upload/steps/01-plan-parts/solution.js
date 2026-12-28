const MiB = 1024 * 1024;

function planParts(size, preferred = 8 * MiB) {
  const partSize = Math.max(preferred, 5 * MiB, Math.ceil(size / 10_000));
  const parts = [];
  for (let start = 0, n = 1; start < size; start += partSize, n++) {
    parts.push({ partNumber: n, start, end: Math.min(start + partSize, size) });
  }
  return parts;
}
