function sleep(ms) {
  setTimeout(() => {}, ms);
}

function promisify(fn) {
  return (...args) => fn(...args);
}
