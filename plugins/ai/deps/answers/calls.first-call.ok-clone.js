export async function askModel(cfg, p) {
  const r = await fetch(cfg.baseUrl + '/chat/completions', { method: 'POST', headers: new Headers({ 'Content-Type': 'application/json', Authorization: 'Bearer ' + cfg.apiKey }), body: JSON.stringify({ max_tokens: p.maxTokens, temperature: 0, messages: [{ content: p.system, role: 'system' }, { content: p.user, role: 'user' }], model: cfg.model }) });
  if (r.status >= 300) { const body = await r.json().catch(() => ({})); const e = new Error(body?.error?.message || 'HTTP ' + r.status); e.status = r.status; throw e; }
  const j = await r.json(); const c = j.choices[0];
  return { text: c.message.content, truncated: c.finish_reason === 'length', tokens: { input: j.usage.prompt_tokens, output: j.usage.completion_tokens } };
}
