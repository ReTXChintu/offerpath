export default async function check(ctx, t) {
  const { InvoiceModule, InvoiceService, RequestContext } = ctx.load('InvoiceModule', 'InvoiceService', 'RequestContext');
  const { http, app } = await ctx.app(InvoiceModule);
  const ids = ['req-1', 'req-2', 'req-3'];
  const all = await Promise.all(ids.map((id) => http.get('/invoices').set('x-request-id', id)));
  t.equal(
    all.map((r) => r.body.requestId),
    ids,
    'Requests at the same time each see their own id',
    `Expected ${ids.join(', ')}, got ${all.map((r) => r.body.requestId ?? 'no id').join(', ')}.`,
  );
  t.equal(
    InvoiceService.built,
    1,
    'InvoiceService is built once',
    `Three requests built InvoiceService ${InvoiceService.built} times. Something it depends on is still request-scoped.`,
  );
  const { value, error } = await ctx.attempt(() => app.get(RequestContext, { strict: false }).requestId);
  t.equal(value, 'none', 'Outside a request the id is "none"', error ? `Asking outside a request failed: ${ctx.describe(error)}` : undefined);
}
