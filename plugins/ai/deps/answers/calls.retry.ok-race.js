const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export async function chatWithRetry(llm, request, o) {
  let last;
  for (let n = 1; n <= o.attempts; n++) {
    const c = new AbortController(); const timer = setTimeout(() => c.abort(), o.timeoutMs);
    try { return await llm.chat({ ...request, signal: c.signal }); }
    catch (e) { last = e; if (e.status && e.status !== 429 && e.status < 500) throw e; if (n === o.attempts) break;
      await wait('retryAfterMs' in e ? e.retryAfterMs : (o.random ?? Math.random)() * o.baseMs * Math.pow(2, n - 1)); }
    finally { clearTimeout(timer); }
  }
  throw last;
}
