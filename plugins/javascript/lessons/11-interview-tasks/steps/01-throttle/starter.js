function throttle(fn, ms) {
  return function (...args) {
    fn.apply(this, args);
  };
}
