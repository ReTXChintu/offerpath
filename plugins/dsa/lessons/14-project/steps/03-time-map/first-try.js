class TimeMap {
  constructor() {
    this.entries = [];
  }

  set(key, value, timestamp) {
    this.entries.push({ key, value, t: timestamp });
  }

  get(key, timestamp) {
    let best = null;
    for (const e of this.entries) {
      if (e.key === key && e.t <= timestamp && (!best || e.t >= best.t)) best = e;
    }
    return best ? best.value : '';
  }
}
