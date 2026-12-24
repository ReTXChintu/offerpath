function debounce(fn, ms) {
  return function (...args) {
    fn.apply(this, args);
  };
}
