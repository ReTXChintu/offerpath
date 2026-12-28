const MiB = 1024 * 1024;

function planParts(size, preferred = 8 * MiB) {
  const parts = [];
  for (let start = 0, n = 0; start < size; start += preferred, n++) {
    parts.push({ partNumber: n, start, end: start + preferred });
  }
  return parts;
}
