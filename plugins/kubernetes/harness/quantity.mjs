// Kubernetes quantities: "250m" CPU, "128Mi" memory. CPU is counted in
// millicores and memory in bytes.
const RE = /^([+-]?(?:\d+\.?\d*|\.\d+))(m|k|M|G|T|P|E|Ki|Mi|Gi|Ti|Pi|Ei|[eE][+-]?\d+)?$/;
const UNIT = {
  '': 1, m: 1e-3, k: 1e3, M: 1e6, G: 1e9, T: 1e12, P: 1e15, E: 1e18,
  Ki: 2 ** 10, Mi: 2 ** 20, Gi: 2 ** 30, Ti: 2 ** 40, Pi: 2 ** 50, Ei: 2 ** 60,
};

/** The value of a quantity in its base unit (cores, bytes), or null when it can't be read. */
export function parseQuantity(q) {
  if (typeof q === 'number') return Number.isFinite(q) ? q : null;
  const m = RE.exec(String(q ?? '').trim());
  if (!m) return null;
  const unit = m[2] ?? '';
  if (/^[eE][+-]?\d+$/.test(unit)) return Number(m[1]) * 10 ** Number(unit.slice(1));
  return Number(m[1]) * UNIT[unit];
}

/** CPU in millicores. */
export const cpuOf = (q) => (q === undefined || q === null ? 0 : Math.round(parseQuantity(q) * 1000));
/** Memory in bytes. */
export const memoryOf = (q) => (q === undefined || q === null ? 0 : parseQuantity(q));

export const formatCpu = (m) => (m % 1000 === 0 ? String(m / 1000) : `${m}m`);
export function formatMemory(bytes) {
  for (const [unit, n] of [['Gi', 2 ** 30], ['Mi', 2 ** 20], ['Ki', 2 ** 10]])
    if (bytes >= n && Number.isInteger(bytes / n)) return `${bytes / n}${unit}`;
  return bytes >= 2 ** 20 ? `${Math.round(bytes / 2 ** 20)}Mi` : String(bytes);
}
/** "25%" of a total, or a plain number. */
export const intOrPercent = (v, total, round = 'up') => {
  if (typeof v === 'string' && v.endsWith('%')) {
    const n = (Number(v.slice(0, -1)) * total) / 100;
    return round === 'up' ? Math.ceil(n) : Math.floor(n);
  }
  return Number(v);
};
