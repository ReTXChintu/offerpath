class EventEmitter {
  #listeners = new Map();

  on(name, fn) {
    const list = this.#listeners.get(name) ?? [];
    list.push(fn);
    this.#listeners.set(name, list);
    return () => this.off(name, fn);
  }

  off(name, fn) {
    const list = this.#listeners.get(name);
    if (!list) return;
    const i = list.findIndex((l) => l === fn || l.original === fn);
    if (i !== -1) list.splice(i, 1);
    if (!list.length) this.#listeners.delete(name);
  }

  emit(name, ...args) {
    const list = this.#listeners.get(name);
    if (!list || !list.length) return false;
    for (const fn of [...list]) fn(...args);
    return true;
  }

  once(name, fn) {
    const wrapper = (...args) => {
      this.off(name, wrapper);
      fn(...args);
    };
    wrapper.original = fn;
    return this.on(name, wrapper);
  }
}
