// Tests for the Authentication plugin's harness: the models the lessons rely
// on (the clock, the browser's cookie and CORS rules, the page reader and its
// CSP, the OpenID provider, the collection), and real checks through the real
// Node helper and pack, as the desktop runs them:
//
//   node scripts/playgrounds/build-packs.mjs auth --install
//   node --test plugins/auth/deps/harness.test.mjs
//
// (In deps/, so the app doesn't ship it with the plugin's files.)
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';

import { createBrowser, parseSetCookie, sameSite } from '../harness/browser.mjs';
import { createClock } from '../harness/clock.mjs';
import { listen } from '../harness/http.mjs';
import { createCollection, createRefreshStore } from '../harness/stores.mjs';
import { loadStep, root, runStep, startLab } from './lab.mjs';

before(startLab);
after(() => runStep.stop());

/** A server that remembers its requests and answers with what `answer` says. */
async function site(answer = () => ({})) {
  const seen = [];
  const server = await listen((req, res) => {
    seen.push({ method: req.method, url: req.url, cookie: req.headers.cookie ?? '', origin: req.headers.origin, site: req.headers['sec-fetch-site'] });
    const { status = 200, headers = {}, body = 'ok' } = answer(req) ?? {};
    res.writeHead(status, headers);
    res.end(body);
  });
  return { ...server, seen };
}

describe('the clock', () => {
  it('stands still until it is moved, and gives Date back', () => {
    const real = Date;
    const clock = createClock();
    const undo = clock.install();
    const first = Date.now();
    assert.equal(new Date().getTime(), first);
    clock.advance(1500);
    assert.equal(Date.now() - first, 1500);
    assert.equal(new Date(0).toISOString(), '1970-01-01T00:00:00.000Z');
    undo();
    assert.equal(Date, real);
  });
});

describe('the model browser: cookies', () => {
  const SHOP = 'https://shop.test';
  const setup = async (setCookie, answer) => {
    const clock = createClock();
    const server = await site((req) => (req.url === '/set' ? { headers: { 'set-cookie': setCookie } } : answer?.(req)));
    const browser = createBrowser(clock);
    browser.site(SHOP, server);
    await browser.visit(`${SHOP}/set`);
    server.seen.length = 0;
    return { clock, server, browser, last: () => server.seen.at(-1).cookie };
  };

  it('reads attributes in any case', () => {
    assert.deepEqual(parseSetCookie('a=b=c; HTTPONLY; samesite=Lax; Max-Age=5'), { name: 'a', value: 'b=c', attrs: { httponly: true, samesite: 'Lax', 'max-age': '5' } });
  });

  for (const [value, expected] of Object.entries({ Strict: ['', '', 'a=1'], Lax: ['a=1', '', 'a=1'], None: ['a=1', 'a=1', 'a=1'] }))
    it(`SameSite=${value}: a link, a form and a form of the same site`, async () => {
      const { server, browser, last } = await setup([`a=1; Path=/; Secure; SameSite=${value}`]);
      const got = [];
      await browser.page('https://evil.test').click(`${SHOP}/x`);
      got.push(last());
      await browser.page('https://evil.test').submit(`${SHOP}/x`, {});
      got.push(last());
      await browser.page('https://blog.shop.test').submit(`${SHOP}/x`, {});
      got.push(last());
      assert.deepEqual(got, expected);
      assert.deepEqual(server.seen.map((r) => r.site), ['cross-site', 'cross-site', 'same-site']);
      await server.close();
    });

  it('the scheme is part of the site', () => {
    assert.equal(sameSite('https://a.shop.test', 'https://shop.test'), true);
    assert.equal(sameSite('http://shop.test', 'https://shop.test'), false);
    assert.equal(sameSite('https://shop.test.evil.test', 'https://shop.test'), false);
  });

  it('hides HttpOnly from scripts, and keeps to Domain, Path and Max-Age', async () => {
    const { clock, server, browser, last } = await setup(['a=1; Path=/; HttpOnly; Secure', 'b=2; Path=/admin; Secure', 'c=3; Path=/; Max-Age=60; Secure', 'd=4; Domain=shop.test; Path=/; Secure']);
    assert.equal(browser.page(SHOP).documentCookie(), 'c=3; d=4');
    await browser.visit(`${SHOP}/admin/x`);
    assert.equal(last(), 'a=1; b=2; c=3; d=4');
    assert.deepEqual(browser.cookies('https://blog.shop.test/').map((c) => c.name), ['d']);
    clock.advance(61_000);
    await browser.visit(`${SHOP}/`);
    assert.equal(last(), 'a=1; d=4');
    await server.close();
  });

  it('refuses what a browser refuses', async () => {
    const { server, browser } = await setup(['__Host-a=1; Secure', '__Host-b=1; Path=/', '__Host-c=1; Path=/; Secure; Domain=shop.test', 'd=1; SameSite=None', 'e=1; Domain=other.test', '__Host-f=1; Path=/; Secure']);
    assert.deepEqual(browser.cookies(`${SHOP}/`).map((c) => c.name), ['__Host-f']);
    assert.equal(browser.refused().length, 5);
    await server.close();
  });

  it('a redirect back from another site counts as coming from there', async () => {
    const other = await site((req) => ({ status: 302, headers: { location: new URL(req.url, 'http://x').searchParams.get('back') } }));
    const { server, browser, last } = await setup(['strict=1; Path=/; Secure; SameSite=Strict', 'lax=1; Path=/; Secure; SameSite=Lax'], (req) =>
      req.url === '/go' ? { status: 302, headers: { location: `${other.url}/?back=${encodeURIComponent(`${SHOP}/back`)}` } } : {},
    );
    const res = await browser.visit(`${SHOP}/go`);
    assert.deepEqual(res.hops.map((h) => h.status), [302, 302, 200]);
    assert.equal(last(), 'lax=1');
    await assert.rejects(browser.visit('https://unknown.test/'), /no server of this check/);
    await Promise.all([server.close(), other.close()]);
  });
});

describe('the model browser: CORS', () => {
  const API = 'https://api.shop.test';
  const APP = 'https://app.shop.test';
  const run = async (headers, options, status = 200) => {
    const server = await site((req) => ({ status: req.method === 'OPTIONS' ? status : 200, headers: { 'content-type': 'application/json', ...headers }, body: '{"secret":1}' }));
    const browser = createBrowser(createClock());
    browser.site(API, server);
    const res = await browser.page(APP).fetch(`${API}/x`, options);
    await server.close();
    return { ...res, methods: server.seen.map((r) => r.method) };
  };
  const json = { method: 'POST', body: { a: 1 } };

  it('sends a simple request without asking, and hides the answer', async () => {
    const r = await run({}, { method: 'POST', body: 'text' });
    assert.deepEqual([r.sent, r.readable, r.methods], [true, false, ['POST']]);
  });
  it('asks before JSON, another method or a header, and needs each of them allowed', async () => {
    assert.deepEqual((await run({}, json)).methods, ['OPTIONS']);
    const open = { 'access-control-allow-origin': APP };
    assert.match((await run(open, json)).why, /content-type is not in/);
    const allowed = { ...open, 'access-control-allow-headers': 'Content-Type, X-Id', 'access-control-allow-methods': 'PATCH' };
    assert.deepEqual((await run(allowed, json)).body, { secret: 1 });
    assert.equal((await run(allowed, { method: 'PATCH', body: {}, headers: { 'X-Id': '1' } })).readable, true);
    assert.match((await run(allowed, { method: 'DELETE' })).why, /DELETE is not in/);
    assert.match((await run(allowed, json, 401)).why, /status 401/);
  });
  it('a wildcard never goes with credentials', async () => {
    const star = { 'access-control-allow-origin': '*' };
    assert.equal((await run(star, {})).readable, true);
    assert.match((await run(star, { credentials: 'include' })).why, /refused with credentials/);
    assert.match((await run({ 'access-control-allow-origin': APP }, { credentials: 'include' })).why, /Allow-Credentials/);
    assert.equal((await run({ 'access-control-allow-origin': APP, 'access-control-allow-credentials': 'true' }, { credentials: 'include' })).readable, true);
  });
});

/** Runs a check script of its own against a small module, through the helper. */
const probe = (checks, code = 'export const x = 1;', options) => runStep({ id: 's', key: 'l/s', checks: `export default async function check(ctx, t) {\n${checks}\n}`, extra: {} }, code, options);
const green = (r) => assert.deepEqual(r.checks.filter((c) => !c.ok), []);

describe('the page reader and the provider, through the helper', () => {
  it('finds scripts as an HTML parser does, and applies a policy', async () => {
    const hash = createHash('sha256').update('own()').digest('base64');
    green(
      await probe(`
        const kinds = (html, csp) => ctx.page(html, { csp }).scripts.map((s) => s.runs);
        t.equal(kinds('<p>&lt;script&gt;x()&lt;/script&gt;</p><textarea><script>x()</script></textarea>'), [], 'text is not a script');
        t.equal(ctx.page('<a href="java\\tscript:x()">a</a><svg onload=x()><iframe srcdoc="<script>x()</script>">').scripts.length, 3, 'addresses, handlers, frames');
        const html = '<script>own()</script><script nonce="n1">x()</script><script src="/a.js"></script><script src="https://cdn.test/a.js"></script><b onclick="x()">b</b>';
        t.equal(kinds(html), [true, true, true, true, true], 'no policy');
        t.equal(kinds(html, "script-src 'self'"), [false, false, true, false, false], 'self');
        t.equal(kinds(html, "default-src 'none'; script-src 'nonce-n1'"), [false, true, false, false, false], 'nonce');
        t.equal(kinds(html, "script-src 'unsafe-inline' https://cdn.test"), [true, true, false, true, true], 'unsafe-inline');
        t.equal(kinds(html, "script-src 'unsafe-inline' 'nonce-n1'"), [false, true, false, false, false], 'a nonce switches unsafe-inline off');
        t.equal(kinds(html, "script-src 'sha256-${hash}'"), [true, false, false, false, false], 'hash');
        t.equal(kinds(html, "default-src 'self'"), [false, false, true, false, false], 'default-src');
        t.equal(kinds(html, "img-src 'self'"), [true, true, true, true, true], 'a policy without scripts');`),
    );
  });

  it('the provider keeps to the protocol', async () => {
    green(
      await probe(`
        const { createHash } = await import('node:crypto');
        const redirect = 'https://app.test/cb';
        const idp = await ctx.provider({ clients: [{ id: 'web', redirectUris: [redirect] }, { id: 'job', secret: 's', scopes: ['a'] }] });
        const doc = await (await fetch(idp.issuer + '/.well-known/openid-configuration')).json();
        t.equal([doc.issuer, doc.jwks_uri], [idp.issuer, idp.endpoints.jwks], 'discovery');
        const verifier = 'v'.repeat(43);
        const challenge = createHash('sha256').update(verifier).digest('base64url');
        const go = async (over = {}) => {
          const q = { response_type: 'code', client_id: 'web', redirect_uri: redirect, scope: 'openid', state: 's', code_challenge: challenge, code_challenge_method: 'S256', ...over };
          const res = await fetch(idp.endpoints.authorize + '?' + new URLSearchParams(q), { redirect: 'manual' });
          return { status: res.status, q: res.headers.get('location') ? Object.fromEntries(new URL(res.headers.get('location')).searchParams) : null };
        };
        const token = async (over = {}, headers) => {
          const res = await fetch(idp.endpoints.token, { method: 'POST', headers, body: new URLSearchParams({ grant_type: 'authorization_code', client_id: 'web', redirect_uri: redirect, code_verifier: verifier, ...over }) });
          return { status: res.status, ...(await res.json()) };
        };
        t.equal([(await go({ redirect_uri: 'https://evil.test' })), (await go({ client_id: 'x' }))].map((r) => [r.status, r.q]), [[400, null], [400, null]], 'never redirects to an unknown address');
        t.equal([(await go({ response_type: 'token' })).q.error, (await go({ code_challenge_method: 'plain' })).q.error], ['unsupported_response_type', 'invalid_request'], 'no implicit flow, no plain PKCE');
        const ok = await go();
        t.equal([ok.q.state, ok.q.iss], ['s', idp.issuer], 'state and iss come back');
        const first = await token({ code: ok.q.code });
        t.ok(first.id_token && first.access_token, 'tokens');
        t.equal((await token({ code: ok.q.code })).error, 'invalid_grant', 'a code works once');
        t.equal((await token({ code: (await go()).q.code, code_verifier: 'w'.repeat(43) })).error, 'invalid_grant', 'the verifier must fit');
        const late = await go();
        ctx.clock.advance(61_000);
        t.equal((await token({ code: late.q.code })).error, 'invalid_grant', 'a code lives a minute');
        t.equal([(await token({ grant_type: 'client_credentials' })).error, (await token({ grant_type: 'client_credentials', client_id: 'job', client_secret: 'x' })).error, (await token({ grant_type: 'client_credentials', client_id: 'job', client_secret: 's', scope: 'b' })).error, (await token({ grant_type: 'password' })).error], ['unauthorized_client', 'invalid_client', 'invalid_scope', 'unsupported_grant_type'], 'what it refuses');
        t.equal((await token({ grant_type: 'client_credentials', client_id: '' }, { authorization: 'Basic ' + btoa('job:s') })).scope, 'a', 'Basic works too');
        t.ok((await (await fetch(idp.endpoints.jwks)).json()).keys.every((k) => k.d === undefined), 'only public keys');
        await idp.rotate();
        t.equal((await (await fetch(idp.endpoints.jwks)).json()).keys.length, 2, 'rotation keeps the old key');
        t.ok([doc.issuer].every((u) => new URL(u).hostname === '127.0.0.1'), '127.0.0.1 only');`),
    );
  });
});

describe('the stores', () => {
  it('a collection knows the operators, and refuses unknown ones', async () => {
    const c = createCollection([{ a: 'x', n: 1 }, { a: 'y', n: 2 }]);
    assert.equal((await c.findOne({ a: { $ne: 'x' } })).n, 2);
    assert.equal((await c.findOne({ a: { $regex: '^y' }, n: { $gt: 1 } })).n, 2);
    assert.equal(await c.findOne({ a: 'z' }), null);
    await assert.rejects(c.findOne({ a: { $where: '1' } }), /unknown operator/);
  });
  it('only one of two parallel callers marks a refresh token', async () => {
    const store = createRefreshStore();
    await store.insert({ hash: 'h', family: 'f' });
    assert.deepEqual((await Promise.all([store.markUsed('h'), store.markUsed('h')])).sort(), [false, true]);
    await store.revokeFamily('f');
    assert.equal((await store.find('h')).revoked, true);
  });
});

describe('checks through the Node helper', () => {
  const red = (r) => r.checks.find((c) => !c.ok);
  const app = (body) => `import express from 'express';\nexport function createApp() {\n  const app = express();\n  ${body}\n  return app;\n}\n`;
  const serve = `const { createApp } = await ctx.load(['createApp']); const { http } = await ctx.serve(createApp()); t.status(await http.get('/'), 200, 'GET /');`;

  it('shows the answers of an app', async () => {
    const r = await probe(serve, app("app.get('/', (req, res) => res.json({ ok: 1 }));"));
    green(r);
    assert.deepEqual(r.output, [{ type: 'json', title: 'GET /', status: 200, value: { ok: 1 } }]);
  });
  it('names the line of a syntax error and of an error at load time', async () => {
    assert.match(red(await probe("await ctx.load(['x']);", 'export const x = 1;\nconst = 2;')).message, /line 2/);
    assert.match(red(await probe("await ctx.load(['x']);", 'export const x = 1;\nnull.y;')).message, /\(your code, line 2\)/);
    assert.match(red(await probe("await ctx.load(['y']);")).message, /Keep `export` on `y`/);
  });
  it('gives up on a silent route', async () => {
    assert.match(red(await probe(serve, app("app.get('/', () => {});"))).message, /No answer to GET \/ after 4 seconds/);
  });
  it('a route that throws is a 500 that names the line, not a page of HTML', async () => {
    const r = await probe(serve, app("app.get('/', () => { throw new Error('<boom>'); });"));
    assert.equal(red(r).got, 'status 500 "Error: <boom> (your code, line 4)"');
    assert.equal(r.output[0].value, 'Error: <boom> (your code, line 4)');
    assert.doesNotMatch(JSON.stringify(r), /node_modules|[A-Z]:\\\\/);
  });
  it('says when no app came back, and reports a crash in the background', async () => {
    assert.match(red(await probe(serve, app('').replace('  return app;\n', ''))).message, /return app/);
    const r = await probe("await ctx.load(['x']); await new Promise((r) => setTimeout(r, 50));", "export const x = 1;\nsetTimeout(() => { throw new Error('later'); }, 1);");
    assert.match(red(r).message, /later \(your code, line 2\)/);
  });
  it('stops an endless loop', async () => {
    assert.equal((await probe("await ctx.load(['x']);", 'while (true) {}', { timeoutMs: 3000 })).stopped, true);
  });
  it('works without the internet and without a temp or home folder (the app gives neither)', async () => {
    const step = loadStep('project/sign-in-with');
    green(await runStep(step, step.solution));
  });
});

describe('the plugin’s files', () => {
  it('parts 2 and 3 of the project use the solution of part 1', () => {
    const { solution } = loadStep('project/tokens');
    assert.equal(loadStep('project/login-service').extra['tokens.mjs'], solution);
    assert.equal(loadStep('project/sign-in-with').extra['tokens.mjs'], solution);
  });
  it('attacks only made-up hosts (.test, example.com) and this computer', () => {
    const allowed = /(^|\.)test$|(^|\.)example\.com$|^localhost$|^[\d.]+$|^0x7f\.1$|^x$/;
    const texts = readdirSync(join(root, 'lessons'), { recursive: true })
      .map(String)
      .filter((f) => /\.(js|mjs|md)$/.test(f))
      .map((f) => [f, readFileSync(join(root, 'lessons', f), 'utf8')]);
    const others = texts.flatMap(([f, text]) => [...text.matchAll(/https?:\/\/([\w.-]+)/g)].map((m) => m[1]).filter((h) => !allowed.test(h)).map((h) => `${f}: ${h}`));
    assert.deepEqual(others, []);
  });
});
