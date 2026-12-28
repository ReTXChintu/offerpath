class LRUCache {
  constructor(capacity) {
    this.capacity = capacity;
    this.values = {};
    this.order = []; // keys, least recently used first
  }

  touch(key) {
    const i = this.order.indexOf(key);
    if (i >= 0) this.order.splice(i, 1);
    this.order.push(key);
  }

  get(key) {
    if (!(key in this.values)) return -1;
    this.touch(key);
    return this.values[key];
  }

  put(key, value) {
    this.values[key] = value;
    this.touch(key);
    if (this.order.length > this.capacity) delete this.values[this.order.shift()];
  }
}
