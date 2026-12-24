async function summarize(promises) {
  const values = await Promise.all(promises);
  return { ok: values, failed: [] };
}

async function fastest(promises) {
  return Promise.race(promises);
}
