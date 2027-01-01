export default async function check(ctx, t) {
  const mod = await ctx.load(['askModel']);
  if (!mod) return;
  const m = await ctx.model();
  const config = { baseUrl: m.url, apiKey: m.apiKey, model: 'small' };
  const prompt = { system: 'You are a polite support agent.', user: 'How long does a refund take?', maxTokens: 50 };
  const ask = (c = config, p = prompt) => ctx.until(mod.askModel(c, p));

  m.reply('It takes 5 to 7 working days.');
  const ok = await ask();
  if (!ctx.finished(t, ok, 'It returns the answer')) return;
  t.equal(ok.value?.text, 'It takes 5 to 7 working days.', 'It returns the answer as `text`');
  const sent = m.requests[0]?.body ?? {};
  t.equal(sent.messages, [{ role: 'system', content: prompt.system }, { role: 'user', content: prompt.user }], 'It sends the system message first, then the user message');
  t.equal([sent.model, sent.max_tokens], ['small', 50], 'It sends the model’s name and the limit for the answer');
  t.equal([ok.value?.truncated, ok.value?.tokens], [false, { input: 15, output: 8 }], 'A complete answer: `truncated` is false, and the tokens come from `usage`');

  m.reply('It takes 5 to 7 working days, and then the bank needs some time to show it on the statement.');
  const cut = await ask(config, { ...prompt, maxTokens: 5 });
  t.equal(cut.value?.truncated, true, 'An answer that hit the limit has `truncated: true`', `The answer was ${ctx.show(cut.value?.text)}. Look at the finish reason.`);

  const wrongKey = await ask({ ...config, apiKey: 'nope' });
  t.equal([wrongKey.error?.status, /Authorization/.test(wrongKey.error?.message)], [401, true], 'A wrong key: an error with the status 401 and the API’s own message',
    wrongKey.error ? `It threw: ${ctx.describe(wrongKey.error)}, with the status ${wrongKey.error.status}.` : 'It threw nothing. fetch does not reject on a 401.');
  m.reply({ fail: 502, body: '<html><h1>Bad gateway</h1></html>' });
  const proxy = await ask();
  t.equal(proxy.error?.status, 502, 'An error page in HTML: still an error with the status 502',
    proxy.error ? `It threw: ${ctx.describe(proxy.error)}. The body was HTML, so parsing it as JSON failed and hid the real problem.` : 'It threw nothing.');
}
