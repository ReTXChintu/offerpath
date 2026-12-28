class MinHeap {
  constructor() {
    this.items = [];
  }

  get size() {
    return this.items.length;
  }

  peek() {
    return this.items.length ? Math.min(...this.items) : undefined;
  }

  push(value) {
    this.items.push(value);
  }

  pop() {
    const a = this.items;
    if (a.length === 0) return undefined;
    let best = 0;
    for (let i = 1; i < a.length; i++) if (a[i] < a[best]) best = i;
    return a.splice(best, 1)[0];
  }
}
