class EventEmitter {
  constructor() {
    this.listeners = {};
  }

  on(name, fn) {
    this.listeners[name] = [fn];
  }

  off(name, fn) {}

  emit(name, ...args) {
    (this.listeners[name] || []).forEach((fn) => fn(...args));
  }

  once(name, fn) {
    this.on(name, fn);
  }
}
