// A small model of what a browser does for security (docs/learn.md, "Node
// plugins"): which cookies it stores and sends (Secure, HttpOnly, SameSite,
// Path, Domain, __Host-), and who may read a response (CORS and preflight).
// Made-up origins such as https://shop.test are mapped to the check's own
// servers on 127.0.0.1; nothing else can be reached.
//
//   const b = ctx.browser();
//   b.site('https://shop.test', server);
//   await b.visit('https://shop.test/account');                 // the address bar
//   await b.page('https://evil.test').submit(url, { to: 'x' }); // a form on another site
//   await b.page('https://evil.test').fetch(url, { credentials: 'include' });
//
// Simplified: a site is the last two labels of a host (real browsers use the
// Public Suffix List); a cookie without SameSite counts as Lax (Chrome does
// that, without its two-minute exception for POST; not every browser does);
// each redirect to another site counts as a click there (browsers differ on
// silent redirects, but a sign-in page has a button).
import { send } from './http.mjs';

const isIp = (host) => /^[\d.]+$/.test(host);
const siteOf = (url) => {
  const u = new URL(url);
  const host = isIp(u.hostname) ? u.hostname : u.hostname.split('.').slice(-2).join('.');
  return `${u.protocol}//${host}`;
};
export const sameSite = (a, b) => siteOf(a) === siteOf(b);

const SIMPLE_METHODS = new Set(['GET', 'HEAD', 'POST']);
const SIMPLE_TYPES = new Set(['application/x-www-form-urlencoded', 'multipart/form-data', 'text/plain']);
const SIMPLE_HEADERS = new Set(['accept', 'accept-language', 'content-language', 'content-type']);
const list = (value) => String(value ?? '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);

/** One Set-Cookie header as `{ name, value, attrs }`, attribute names in lower case. */
export function parseSetCookie(header) {
  const [pair, ...rest] = header.split(';');
  const eq = pair.indexOf('=');
  const attrs = {};
  for (const part of rest) {
    const at = part.indexOf('=');
    const key = (at < 0 ? part : part.slice(0, at)).trim().toLowerCase();
    attrs[key] = at < 0 ? true : part.slice(at + 1).trim();
  }
  return { name: pair.slice(0, eq).trim(), value: pair.slice(eq + 1).trim(), attrs };
}

export function createBrowser(clock) {
  const servers = new Map();
  let jar = [];
  const refused = [];

  const portOf = (url) => {
    const u = new URL(url);
    const port = servers.get(u.origin);
    if (port) return port;
    if (u.hostname === '127.0.0.1' && u.protocol === 'http:' && u.port) return Number(u.port);
    return null;
  };

  function store(url, headers) {
    const u = new URL(url);
    for (const header of headers) {
      const { name, value, attrs } = parseSetCookie(header);
      const no = (why) => refused.push(`${name}: ${why}`);
      const secure = attrs.secure === true;
      const domain = typeof attrs.domain === 'string' && attrs.domain ? attrs.domain.replace(/^\./, '').toLowerCase() : null;
      const samesite = String(attrs.samesite ?? 'lax').toLowerCase();
      if (secure && u.protocol !== 'https:' && !isIp(u.hostname)) { no('a Secure cookie from an http page'); continue; }
      if (samesite === 'none' && !secure) { no('SameSite=None needs Secure'); continue; }
      if (domain && u.hostname !== domain && !u.hostname.endsWith(`.${domain}`)) { no('its Domain is another host'); continue; }
      if (name.startsWith('__Host-') && (!secure || domain || attrs.path !== '/')) { no('__Host- needs Secure, Path=/ and no Domain'); continue; }
      if (name.startsWith('__Secure-') && !secure) { no('__Secure- needs Secure'); continue; }
      const path = typeof attrs.path === 'string' && attrs.path.startsWith('/') ? attrs.path : '/';
      const expires =
        attrs['max-age'] !== undefined
          ? clock.now() + Number(attrs['max-age']) * 1000
          : attrs.expires
            ? Date.parse(attrs.expires)
            : Infinity;
      const host = domain ?? u.hostname;
      jar = jar.filter((c) => !(c.name === name && c.host === host && c.path === path));
      if (expires > clock.now())
        jar.push({ name, value, host, hostOnly: !domain, path, secure, httpOnly: attrs.httponly === true, sameSite: samesite, expires });
    }
  }

  const matching = (url) => {
    const u = new URL(url);
    jar = jar.filter((c) => c.expires > clock.now());
    return jar.filter(
      (c) =>
        (c.hostOnly ? u.hostname === c.host : u.hostname === c.host || u.hostname.endsWith(`.${c.host}`)) &&
        (u.pathname === c.path || u.pathname.startsWith(c.path.endsWith('/') ? c.path : `${c.path}/`)) &&
        (!c.secure || u.protocol === 'https:' || isIp(u.hostname)),
    );
  };

  /** Sends one request the way a browser would, with the cookies this kind of request may carry. */
  async function request(url, { method, headers = {}, body, from, navigation, credentials = true }) {
    const u = new URL(url);
    const port = portOf(url);
    if (!port) throw new Error(`The model browser can't open ${u.origin}: no server of this check has that address.`);
    const cross = from !== null && !sameSite(from, url);
    const cookies = credentials
      ? matching(url).filter((c) => !cross || c.sameSite === 'none' || (c.sameSite === 'lax' && navigation && method === 'GET'))
      : [];
    const site = from === null ? 'none' : new URL(from).origin === u.origin ? 'same-origin' : cross ? 'cross-site' : 'same-site';
    const all = {
      host: u.host,
      'x-forwarded-proto': u.protocol.slice(0, -1),
      'sec-fetch-site': site,
      'sec-fetch-mode': navigation ? 'navigate' : site === 'same-origin' ? 'same-origin' : 'cors',
      ...headers,
    };
    if (cookies.length) all.cookie = cookies.map((c) => `${c.name}=${c.value}`).join('; ');
    if (body !== undefined) all['content-length'] = String(Buffer.byteLength(body));
    const res = await send(port, { method, path: u.pathname + u.search, headers: all, body });
    if (credentials) store(url, res.setCookies);
    return res;
  }

  /** A navigation: follows redirects like the address bar does. `from` is the page that caused it. */
  async function navigate(url, { from = null, method = 'GET', headers = {}, body, follow = true } = {}) {
    const hops = [];
    for (let i = 0; i < 10; i++) {
      const res = await request(url, { method, headers, body, from, navigation: true });
      hops.push({ url, status: res.status, location: res.headers.location ?? null });
      const location = res.headers.location;
      if (!location || res.status < 300 || res.status > 399) return { ...res, url, hops, stopped: false };
      const next = new URL(location, url).href;
      if (!follow || !portOf(next)) return { ...res, url, next, hops, stopped: true };
      // Coming back from another site counts as coming from there, as if the user had pressed a button on its page.
      if (!sameSite(url, next)) from = url;
      if (res.status !== 307 && res.status !== 308) {
        method = 'GET';
        body = undefined;
        headers = {};
      }
      url = next;
    }
    throw new Error('Too many redirects.');
  }

  return {
    /** Maps a made-up origin to a server of this check. */
    site(origin, server) {
      servers.set(new URL(origin).origin, server.port);
    },
    /** The user types an address, or follows a bookmark. */
    visit: (url, options) => navigate(url, options),
    /** A page that is open at `origin`: what its scripts, links and forms can do. */
    page(origin) {
      const from = new URL(origin).origin;
      return {
        click: (url, options) => navigate(url, { ...options, from }),
        submit: (url, fields = {}, { type = 'application/x-www-form-urlencoded', follow } = {}) =>
          navigate(url, {
            from,
            follow,
            method: 'POST',
            headers: { origin: from, referer: `${from}/`, 'content-type': type },
            body: type === 'text/plain' ? String(fields) : new URLSearchParams(fields).toString(),
          }),
        /**
         * fetch() from this page: `{ sent, readable, status, body }`. `sent` says
         * if the real request reached the server, `readable` if the page's script
         * may see the answer, `why` what the browser said no to.
         */
        async fetch(url, { method = 'GET', headers = {}, body, credentials = 'same-origin' } = {}) {
          const sameOrigin = new URL(url).origin === from;
          const withCookies = credentials === 'include' || (credentials === 'same-origin' && sameOrigin);
          const own = Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]));
          const payload = body === undefined || typeof body === 'string' ? body : JSON.stringify(body);
          if (payload !== undefined && !own['content-type']) own['content-type'] = typeof body === 'string' ? 'text/plain' : 'application/json';
          const sentHeaders = { ...own, ...(sameOrigin && method === 'GET' ? {} : { origin: from }), referer: `${from}/` };
          const no = (why, extra = {}) => ({ sent: false, readable: false, why, ...extra });
          const allows = (res) => {
            const origin = res.headers['access-control-allow-origin'];
            if (origin === undefined) return 'no Access-Control-Allow-Origin header';
            if (origin === '*' && withCookies) return 'Access-Control-Allow-Origin: * is refused with credentials';
            if (origin !== '*' && origin !== from) return `Access-Control-Allow-Origin is ${origin}`;
            if (withCookies && res.headers['access-control-allow-credentials'] !== 'true') return 'no Access-Control-Allow-Credentials: true';
            return null;
          };
          if (!sameOrigin) {
            const type = String(own['content-type'] ?? '').split(';')[0].trim();
            const special = Object.keys(own).filter((h) => !SIMPLE_HEADERS.has(h) || (h === 'content-type' && !SIMPLE_TYPES.has(type)));
            if (!SIMPLE_METHODS.has(method) || special.length) {
              const pre = await request(url, {
                method: 'OPTIONS',
                from,
                credentials: false,
                headers: {
                  origin: from,
                  'access-control-request-method': method,
                  ...(special.length ? { 'access-control-request-headers': special.sort().join(',') } : {}),
                },
              });
              const problem = allows(pre);
              if (problem) return no(`preflight: ${problem}`, { preflight: pre });
              if (pre.status < 200 || pre.status > 299) return no(`preflight: status ${pre.status}`, { preflight: pre });
              const methods = list(pre.headers['access-control-allow-methods']);
              const allowed = list(pre.headers['access-control-allow-headers']);
              if (!SIMPLE_METHODS.has(method) && !methods.includes(method.toLowerCase()) && !(methods.includes('*') && !withCookies))
                return no(`preflight: ${method} is not in Access-Control-Allow-Methods`, { preflight: pre });
              const missing = special.find((h) => !allowed.includes(h) && !(allowed.includes('*') && !withCookies && h !== 'authorization'));
              if (missing) return no(`preflight: ${missing} is not in Access-Control-Allow-Headers`, { preflight: pre });
            }
          }
          const res = await request(url, { method, headers: sentHeaders, body: payload, from, credentials: withCookies });
          const problem = sameOrigin ? null : allows(res);
          if (problem) return { sent: true, readable: false, why: problem, seenByServer: res.status };
          let json = null;
          try {
            json = JSON.parse(res.text);
          } catch {
            /* not JSON */
          }
          return { sent: true, readable: true, status: res.status, headers: res.headers, body: json ?? res.text };
        },
        /** What a script on this page gets from document.cookie (never an HttpOnly cookie). */
        documentCookie: () => matching(`${from}/`).filter((c) => !c.httpOnly).map((c) => `${c.name}=${c.value}`).join('; '),
      };
    },
    /** The cookies the browser holds for an address, with their attributes. */
    cookies: (url) => matching(url).map((c) => ({ ...c })),
    cookie: (url, name) => matching(url).find((c) => c.name === name),
    /** Plants a cookie, as an attacker on a sibling subdomain or an open network could. */
    plant: (url, header) => store(url, [header]),
    /** The cookies it refused to store, and why. */
    refused: () => refused.slice(),
    clear() {
      jar = [];
    },
  };
}
