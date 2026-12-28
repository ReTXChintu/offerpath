class TimeMap {
  constructor() {
    this.byKey = new Map(); // key -> [{ t, value }], sorted by t (sets come in time order)
  }

  set(key, value, timestamp) {
    if (!this.byKey.has(key)) this.byKey.set(key, []);
    this.byKey.get(key).push({ t: timestamp, value });
  }

  get(key, timestamp) {
    const list = this.byKey.get(key);
    if (!list) return '';
    // Binary search: the first entry with t > timestamp; the answer is just before it.
    let lo = 0;
    let hi = list.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (list[mid].t <= timestamp) lo = mid + 1;
      else hi = mid;
    }
    return lo === 0 ? '' : list[lo - 1].value;
  }
}
