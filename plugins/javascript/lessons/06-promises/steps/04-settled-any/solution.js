async function summarize(promises) {
  const results = await Promise.allSettled(promises);
  return {
    ok: results.filter((r) => r.status === 'fulfilled').map((r) => r.value),
    failed: results.filter((r) => r.status === 'rejected').map((r) => r.reason.message),
  };
}

async function fastest(promises) {
  try {
    return await Promise.any(promises);
  } catch {
    throw new Error('All mirrors failed');
  }
}
