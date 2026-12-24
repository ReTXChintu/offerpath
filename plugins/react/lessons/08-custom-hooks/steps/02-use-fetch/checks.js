/** A fake fetch: each call waits until the check settles it; an abort rejects with AbortError. */
function fakeFetcher() {
  const calls = [];
  const fetcher = (url, options = {}) =>
    new Promise((resolve, reject) => {
      const call = { url, signal: options.signal, resolve, reject };
      calls.push(call);
      options.signal?.addEventListener('abort', () => {
        const e = new Error('The operation was aborted.');
        e.name = 'AbortError';
        reject(e);
      });
    });
  return { fetcher, calls };
}

export default async function check(ctx, t) {
  const { useFetch } = await ctx.load();
  if (typeof useFetch !== 'function') return t.fail('useFetch is exported', 'Export a function named useFetch.');
  const { render, screen, act } = ctx.rtl;
  const { fetcher, calls } = fakeFetcher();
  function Probe({ url }) {
    const { data, error, loading } = useFetch(url, fetcher);
    return <p data-testid="out">{loading ? 'Loading' : error ? `Error: ${error.message}` : `Data: ${data}`}</p>;
  }
  const out = () => screen.getByTestId('out').textContent;
  const view = render(<Probe url="/jobs?page=1" />);
  t.equal(out(), 'Loading', 'It starts loading');
  view.rerender(<Probe url="/jobs?page=2" />);
  const first = calls.find((c) => c.url === '/jobs?page=1');
  const second = calls.find((c) => c.url === '/jobs?page=2');
  if (!first || !second) return t.fail('It calls the fetcher for each url', `The fetcher was called for: ${calls.map((c) => c.url).join(', ') || 'nothing'}.`);
  t.ok(first.signal?.aborted === true, 'Changing the url aborts the old request', first.signal ? 'The first request’s signal was not aborted. Abort the controller in the effect’s cleanup.' : 'The fetcher got no signal. Pass an AbortController’s signal as the second argument.');
  await act(async () => second.resolve('page 2'));
  await act(async () => first.resolve('page 1'));
  t.equal(out(), 'Data: page 2', 'A late answer for the old url is ignored', out() === 'Data: page 1' ? 'Page 1 answered last and replaced page 2: the race condition. Ignore answers from an aborted request.' : undefined);
  t.ok(!/AbortError|aborted/i.test(out()), 'An abort is not shown as an error');
  view.rerender(<Probe url="/jobs?page=3" />);
  t.equal(out(), 'Loading', 'A new url shows Loading again');
  const third = calls.find((c) => c.url === '/jobs?page=3');
  await act(async () => third?.reject(new Error('Network down')));
  t.equal(out(), 'Error: Network down', 'A failure sets error and stops loading');
}
