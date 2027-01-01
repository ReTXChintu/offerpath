export async function chatWithFallback(llm, request, { models, timeoutMs, accept }) { const tried = [];
  for (const model of models) { let reason; try { const r = await llm.chat({ ...request, model, signal: AbortSignal.timeout(timeoutMs) }); if (accept(r)) return { tried, model, text: r.text }; reason = 'rejected'; } catch (e) { if ([400, 401, 403].includes(e.status)) throw e; reason = e.name === 'TimeoutError' ? 'timeout' : e.status ? 'status ' + e.status : 'no answer'; } tried.push({ model, reason }); }
  const e = new Error('all'); e.code = 'ALL_FAILED'; e.tried = tried; throw e; }
