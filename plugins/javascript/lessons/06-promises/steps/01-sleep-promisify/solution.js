function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function promisify(fn) {
  return (...args) =>
    new Promise((resolve, reject) => {
      fn(...args, (err, value) => {
        if (err) reject(err);
        else resolve(value);
      });
    });
}
