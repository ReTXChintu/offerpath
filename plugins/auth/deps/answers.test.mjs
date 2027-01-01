// Wrong and alternative answers for the Authentication lab, run through the
// real Node helper and pack. `plugins:verify` proves that each solution passes
// and each starter fails; this proves that the checks judge behaviour:
//   - an answer with ONE hole left open is red, on the check that is about it;
//   - another correct way to write it is green.
//
//   node scripts/playgrounds/build-packs.mjs auth --install
//   node --test plugins/auth/deps/answers.test.mjs
//
// Each entry changes the step's own solution: [text to find, its replacement], …
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';

import { loadStep, root, runStep, startLab } from './lab.mjs';

/** key → { wrong: [name, the red check's label, ...changes], other: [name, ...changes] } */
const ANSWERS = {
  'basics/closed-by-default': {
    wrong: [
      ['a missing role check', /member on an admin route/, ['if (route.role && user.role !== route.role)', 'if (false)']],
      ['the token is not checked for its scheme', /another scheme or no scheme/, ["/^Bearer (.+)$/i.exec(req.headers.authorization ?? '')?.[1]", "(req.headers.authorization ?? '').split(' ').at(-1)"], ["findUser(token) : null", "findUser(token.replace('dG9rZW4=', 'token-ravi')) : null"]],
      ['only a route with a role is closed', /somebody forgot to mark/, ['if (route.public === true)', 'if (route.public || (!route.role && !route.protected))']],
    ],
    other: [
      ['public routes first, then one app.use', ['  for (const route of routes) {\n    if (route.public === true) app[route.method](route.path, route.handler);\n    else app[route.method](route.path, allow(route), route.handler);\n  }', '  for (const r of routes.filter((r) => r.public)) app[r.method](r.path, r.handler);\n  app.use(allow({}));\n  for (const r of routes.filter((r) => !r.public)) app[r.method](r.path, allow(r), r.handler);']],
    ],
  },
  'passwords/hash-password': {
    wrong: [
      ['one salt for everybody', /Two people with the same password/, ['const salt = randomBytes(16);', "const salt = Buffer.from('0123456789abcdef');"]],
      ['a cost that is too low', /slow enough/, ['N: 16384', 'N: 1024']],
      ['the cost is not read from the text', /older hash/, ['N: Number(N), r: Number(r), p: Number(p)', '...COST']],
      ['the synchronous scrypt', /goes on working/, ['import { randomBytes, scrypt as scryptCallback, timingSafeEqual }', 'import { randomBytes, scryptSync, scrypt as scryptCallback, timingSafeEqual }'], ['const hash = await scrypt(', 'const hash = scryptSync(']],
      ['no password crashes', /without a password/, ["if (typeof stored !== 'string') return false;", '']],
    ],
    other: [
      ['a stronger cost and a longer salt', ['p: 5', 'p: 6'], ['const salt = randomBytes(16);', 'const salt = randomBytes(32);']],
      ['Buffer.equals instead of timingSafeEqual', ['timingSafeEqual(actual, expected)', 'actual.equals(expected)']],
    ],
  },
  'passwords/quiet-login': {
    wrong: [
      ['a dummy that is no hash', /same slow work/, ["(await dummyHash())", "'no hash'"]],
      ['the dummy’s password signs in', /doesn’t exist/, ['if (!user || !right)', 'if (!right)'], ['id: user.id, email: user.email', 'id: user?.id, email: user?.email']],
      ['capitals matter', /Capitals/, ['String(email).trim().toLowerCase()', 'email']],
    ],
    other: [
      ['hashing the password instead of verifying a dummy', ["const right = await passwords.verify(password, user?.passwordHash ?? (await dummyHash()));", "const right = user ? await passwords.verify(password, user.passwordHash) : (await passwords.hash(password), false);"]],
    ],
  },
  'passwords/reset-link': {
    wrong: [
      ['the token itself is the key', /reads the table/, ['put({ key: keyOf(token)', 'put({ key: token'], ['resets.take(keyOf(token))', 'resets.take(token)']],
      ['sessions go on', /all sessions/, ['await sessions.endAll(row.userId);', '']],
      ['a link that never ends', /30 minutes/, ['|| row.expiresAt <= Date.now()', '']],
      ['older links stay alive', /replaces the older/, ['      await resets.removeFor(user.id);\n', '']],
      ['Math.random', /can’t be guessed/, ["randomBytes(32).toString('base64url')", "Math.random().toString(36).slice(2).padEnd(30, 'x')"]],
    ],
    other: [['a hex token and an HMAC as the key', ["randomBytes(32).toString('base64url')", "randomBytes(24).toString('hex')"], ["createHash('sha256').update", "createHmac('sha256', 'pepper').update"], ['import { createHash,', 'import { createHmac,']]],
  },
  'sessions/session-cookie': {
    wrong: [
      ['readable by scripts', /script in the page/, ['httpOnly: true, ', '']],
      ['SameSite=None', /form on another site/, ["sameSite: 'lax'", "sameSite: 'none'"]],
      ['SameSite=Strict', /link in a mail/, ["sameSite: 'lax'", "sameSite: 'strict'"]],
      ['not Secure', /keeps a cookie/, ['secure: true, ', '']],
      ['a random-looking id that isn’t random', /long random id/, ["randomBytes(32).toString('base64url')", "`session-of-${user.id}-0123456789`"]],
    ],
    other: [['a UUID, and the header written by hand', ["randomBytes(32).toString('base64url')", 'randomUUID()'], ['import { randomBytes }', 'import { randomUUID }'], ["res.cookie(COOKIE, id, { httpOnly: true, secure: true, sameSite: 'lax', path: '/' });", 'res.append("Set-Cookie", `${COOKIE}=${id}; Path=/; HttpOnly; Secure; SameSite=Lax`);']]],
  },
  'sessions/new-id-at-login': {
    wrong: [
      ['the old session stays', /before the login is dead/, ['    sessions.delete(req.sid);\n    start(req, res, { ...req.session, userId: user.id });', '    start(req, res, Object.assign(req.session, { userId: user.id }));']],
      ['a new id that keeps the old one signed in', /Fixation/, ['    sessions.delete(req.sid);\n    start(req, res, { ...req.session, userId: user.id });', '    start(req, res, Object.assign(req.session, { userId: user.id }));']],
      ['the id of the client is adopted', /not adopted/, ["    req.sid = randomBytes(32).toString('base64url');\n    req.session = data;", "    req.sid = (data.userId ? null : req.cookies[COOKIE]) ?? randomBytes(32).toString('base64url');\n    req.session = data;"]],
      ['logout only clears the cookie', /copy of the id/, ["  app.post('/logout', (req, res) => {\n    sessions.delete(req.sid);", "  app.post('/logout', (req, res) => {"]],
      ['the basket is lost', /basket comes along/, ['{ ...req.session, userId: user.id }', '{ basket: [], userId: user.id }']],
    ],
    other: [['a changed session object under a new id', ['    sessions.delete(req.sid);\n    start(req, res, { ...req.session, userId: user.id });', '    const { session, sid } = req;\n    session.userId = user.id;\n    start(req, res, session);\n    sessions.delete(sid);']]],
  },
  'jwt/one-algorithm': {
    wrong: [
      ['HS256 stays allowed', /Confusion/, ["if (decode(header).alg !== 'RS256') throw new Error('Unexpected algorithm');", "const { alg } = decode(header);\n  if (alg === 'HS256') { if (createHmac('sha256', publicKeyPem).update(`${header}.${payload}`).digest('base64url') !== signature) throw new Error('Bad'); return decode(payload); }\n  if (alg !== 'RS256') throw new Error('Unexpected');"], ['import { createVerify }', 'import { createHmac, createVerify }']],
      ['the result of the check is ignored', /changed payload/, ["if (!verifier.verify(publicKeyPem, signature, 'base64url')) throw new Error('Bad signature');", "verifier.verify(publicKeyPem, signature, 'base64url');"]],
      ['only "none" is refused', /nobody planned/, ["if (decode(header).alg !== 'RS256') throw new Error('Unexpected algorithm');", "const { alg } = decode(header);\n  if (/none/i.test(alg)) throw new Error('none');\n  if (alg !== 'RS256') return decode(payload);"]],
    ],
    other: [['crypto.verify in one call', ["  const verifier = createVerify('RSA-SHA256').update(`${header}.${payload}`);\n  if (!verifier.verify(publicKeyPem, signature, 'base64url')) throw new Error('Bad signature');", "  if (!verify('RSA-SHA256', Buffer.from(`${header}.${payload}`), publicKeyPem, Buffer.from(signature, 'base64url'))) throw new Error('Bad signature');"], ['import { createVerify }', 'import { verify }']]],
  },
  'jwt/check-the-claims': {
    wrong: [
      ['no audience', /quiz app/, ['      audience,\n', '']],
      ['no issuer', /Another issuer/, ['      issuer,\n', '']],
      ['no type', /ID token/, ["      typ: 'at+jwt',\n", '']],
      ['exp not demanded', /without exp/, ["requiredClaims: ['exp', 'sub']", "requiredClaims: ['sub']"]],
      ['an hour of tolerance', /45 seconds/, ['clockTolerance: 30', 'clockTolerance: 3600']],
    ],
    other: [['the claims compared by hand', ["      typ: 'at+jwt',\n", ''], ["      requiredClaims: ['exp', 'sub'],\n", ''], ['const { payload } =', 'const { payload, protectedHeader } ='], ['    return { userId', "    if (protectedHeader.typ !== 'at+jwt' || !payload.exp || !payload.sub) throw new Error('Not an access token');\n    return { userId"]]],
  },
  'keys/rotate-keys': {
    wrong: [
      ['the private key is published', /No private key/, ['exportJWK(k.publicKey)', 'exportJWK(k.privateKey)']],
      ['the old key leaves at once', /before and after/, ['k.until === null || k.until > Date.now()', 'k.until === null']],
      ['the old key stays for ever', /old key is gone/, ['k.until === null || k.until > Date.now()', 'true']],
      ['no kid in the header', /names its key/, ["{ alg: 'ES256', kid }", "{ alg: 'ES256' }"]],
    ],
    other: [['the lifetime written as text', ['.setExpirationTime(now + tokenSeconds)', '.setExpirationTime(`${tokenSeconds}s`)']]],
  },
  'keys/follow-the-jwks': {
    wrong: [
      ['a key set per token', /one fetch/, ['  const keys = createRemoteJWKSet(new URL(jwksUrl));\n', ''], ['jwtVerify(token, keys,', 'jwtVerify(token, createRemoteJWKSet(new URL(jwksUrl)),']],
      ['no cool-down', /20 fetches/, ['createRemoteJWKSet(new URL(jwksUrl))', 'createRemoteJWKSet(new URL(jwksUrl), { cooldownDuration: 0 })']],
      ['keys fetched only once', /without a restart/, ['const keys = createRemoteJWKSet(new URL(jwksUrl));', 'let set;\n  const keys = async (h, t) => (set ??= createLocalJWKSet(await (await fetch(jwksUrl)).json()))(h, t);'], ['import { createRemoteJWKSet,', 'import { createLocalJWKSet,']],
      ['no audience', /Another audience/, ['issuer, audience, algorithms', 'issuer, algorithms']],
    ],
    other: [['shorter limits of its own', ['createRemoteJWKSet(new URL(jwksUrl))', 'createRemoteJWKSet(new URL(jwksUrl), { cooldownDuration: 20_000, cacheMaxAge: 300_000 })']]],
  },
  'refresh/use-once': {
    wrong: [
      ['look first, then mark', /same moment/, ["if (!(await store.markUsed(row.hash))) throw new Error('Refresh token already used');", "if (row.used) throw new Error('used');\n      await store.markUsed(row.hash);"]],
      ['never marked', /dead after its use/, ["if (!(await store.markUsed(row.hash))) throw new Error('Refresh token already used');", '']],
      ['never expires', /after 30 days/, [' || row.expiresAt <= Date.now()', '']],
      ['stored as it is', /can’t be used to refresh/, ["createHash('sha256').update(String(token)).digest('hex')", 'String(token)']],
    ],
    other: [['base64 of a SHA-512', ["createHash('sha256').update(String(token)).digest('hex')", "createHash('sha512').update(String(token)).digest('base64')"]]],
  },
  'refresh/catch-the-thief': {
    wrong: [
      ['reuse only refused', /thief’s new token/, ['        await store.revokeFamily(row.family);\n        throw new Error(\'Refresh token reused\');', "        throw new Error('Refresh token reused');"]],
      ['revoked not looked at', /thief’s new token/, ['!row || row.revoked ||', '!row ||'], ["if ((await store.find(row.hash)).revoked)", 'if (false)']],
      ['a new family for each token', /thief’s new token|very old token/, ['await add(row.userId, row.family)', 'await add(row.userId, randomUUID())']],
      ['one family per user', /phone stays/, ['add(userId, randomUUID())', 'add(userId, userId)']],
    ],
    other: [['a check before the insert', ["      const next = await add(row.userId, row.family);\n", "      if ((await store.find(row.hash)).revoked) throw new Error('Refresh token revoked');\n      const next = await add(row.userId, row.family);\n"]]],
  },
  'oauth/start-sign-in': {
    wrong: [
      ['the challenge in hex', /redeems the code|sends a code back/, ["digest('base64url')", "digest('hex')"]],
      ['the plain method', /doesn’t leave|S256/, ["createHash('sha256').update(verifier).digest('base64url')", 'verifier'], ["'S256'", "'plain'"]],
      ['the same state each time', /random and new/, ['const state = random();', "const state = 'a-state-that-never-changes';"]],
      ['a verifier that is too short', /43 to 128/, ['randomBytes(32)', 'randomBytes(20)']],
    ],
    other: [['searchParams one by one, a longer verifier', ['const verifier = random();', 'const verifier = random() + random();']]],
  },
  'oauth/callback': {
    wrong: [
      ['undefined equals undefined', /never started|neither side/, ["  if (!transaction?.state) throw new Error('No sign-in was started in this browser');\n", ''], ["query.get('state') !== transaction.state", "(query.get('state') ?? undefined) !== transaction?.state"], ['transaction.verifier', 'transaction?.verifier']],
      ['no issuer check', /another issuer/, ["  if (query.get('iss') !== issuer) throw new Error('Answer from another issuer');\n", '']],
      ['the error is not read', /user says no/, ["  if (query.has('error')) throw new Error(`The provider said no: ${query.get('error')}`);\n", '']],
      ['a failed exchange is returned', /another sign-in is an error|in trouble/, ['  if (!response.ok) throw new Error(`The token endpoint answered ${response.status}`);\n', '']],
    ],
    other: [['the form written as text', ['body: new URLSearchParams({', "headers: { 'content-type': 'application/x-www-form-urlencoded' },\n    body: new URLSearchParams({"], ['      code_verifier: transaction.verifier,\n    }),', '      code_verifier: transaction.verifier,\n    }).toString(),']]],
  },
  'oauth/service-token': {
    wrong: [
      ['the value is cached, not the promise', /share one request/, ['    pending = mine;\n    mine.catch', '    mine.then(() => (pending = mine)).catch(() => {});\n    mine.catch']],
      ['renewed only at the end', /Twenty seconds before/, ['const EARLY = 30_000;', 'const EARLY = 0;']],
      ['the failure is cached', /tries again/, ['if (pending === mine) pending = null;', '']],
      ['errors are not seen', /failed request rejects/, ['    if (!response.ok) throw new Error(`The token endpoint answered ${response.status}`);\n', '']],
    ],
    other: [['Basic authentication', ["      method: 'POST',\n", "      method: 'POST',\n      headers: { authorization: `Basic ${btoa(`${clientId}:${clientSecret}`)}` },\n"], ['        client_id: clientId,\n        client_secret: clientSecret,\n', '']]],
  },
  'oauth/scopes': {
    wrong: [
      ['a piece of the text is enough', /another scope/, [".split(' ').includes(scope)", '.includes(scope)']],
      ['the scope is enough to delete', /somebody else’s note/, ['!note || note.ownerId !== req.claims.sub', '!note']],
      ['the list shows everything', /only the caller’s/, ['.filter((note) => note.ownerId === req.claims.sub)', '']],
      ['401 for a missing scope', /403/, ['.status(403)', '.status(401)']],
    ],
    other: [['a regular expression with borders', [".split(' ').includes(scope)", '.match(new RegExp(`(^| )${scope}( |$)`))']]],
  },
  'oidc/check-the-id-token': {
    wrong: [
      ['no nonce', /Another nonce/, ["    if (!nonce || payload.nonce !== nonce) throw new Error('Wrong nonce');\n", '']],
      ['two missing nonces', /either side/, ['!nonce || payload.nonce !== nonce', 'payload.nonce !== nonce']],
      ['no audience', /another client/, ['      audience: clientId,\n', '']],
      ['any email', /unverified email/, ['payload.email_verified === true ? payload.email : null', 'payload.email ?? null']],
      ['only false counts as unverified', /doesn’t say/, ['payload.email_verified === true ? payload.email : null', 'payload.email_verified === false ? null : payload.email']],
      ['the subject alone', /known by issuer/, ['`${payload.iss}|${payload.sub}`', 'payload.sub']],
    ],
    other: [['the configured issuer in the key', ['${payload.iss}|', '${issuer}|']]],
  },
  'access/whose-invoice': {
    wrong: [
      ['403 for a foreign one', /shows nothing/, ["    if (!req.invoice) return res.status(404).json({ error: 'not found' });", "    if (!req.invoice) return res.status((await invoices.findOne({ id: req.params.id })) ? 403 : 404).json({ error: 'not found' });"]],
      ['the query can change the owner', /\?ownerId=u2/, ['invoices.find({ ownerId: req.user.id })', 'invoices.find({ ownerId: req.user.id, ...req.query })']],
      ['everything except the owner', /are ignored/, ['for (const field of EDITABLE) if (Object.hasOwn(req.body ?? {}, field)) changes[field] = req.body[field];', 'Object.assign(changes, req.body);\n    delete changes.ownerId;']],
      ['fields that were not sent are emptied', /a field that wasn’t sent/, ['if (Object.hasOwn(req.body ?? {}, field)) changes[field] = req.body[field];', "changes[field] = req.body[field] ?? '';"]],
    ],
    other: [['load, then compare', ['invoices.findOne({ id: req.params.id, ownerId: req.user.id });', 'invoices.findOne({ id: req.params.id });\n    if (req.invoice?.ownerId !== req.user.id) req.invoice = null;']]],
  },
  'access/policy': {
    wrong: [
      ['an admin of any tenant', /another tenant/, ['if (!user.tenantId || user.tenantId !== doc.tenantId)', "if (user.role !== 'admin' && user.tenantId !== doc.tenantId)"]],
      ['a rule table that is a plain object', /unknown role|crash|Two missing/, ['new Map([', 'Object.fromEntries(['], ['RULES.get(`${user.role}:${action}`)', "RULES[`${user.role}:${action}`] ?? ({})[user.role]"]],
      ['suspended is forgotten', /suspended/, [' || user.suspended', '']],
      ['admins edit the archive', /rules for an admin/, ["  if (action === 'edit' && doc.status === 'archived') return false;\n", '']],
      ['undefined equals undefined', /missing tenants/, ['!user.tenantId || ', '']],
    ],
    other: [['a switch', ["  const rule = RULES.get(`${user.role}:${action}`);\n  return rule ? rule(user, doc) : false;", "  switch (user.role) {\n    case 'admin': return ['read', 'edit', 'delete', 'publish'].includes(action);\n    case 'editor':\n      if (action === 'delete') return doc.status === 'draft' && doc.ownerId === user.id;\n      return action === 'read' || action === 'edit';\n    case 'viewer': return action === 'read' && doc.status === 'published';\n    default: return false;\n  }"]]],
  },
  'browser/foreign-form': {
    wrong: [
      ['a prefix', /Look-alikes/, ['req.headers.origin !== origin', "!req.headers.origin?.startsWith(origin)"]],
      ['a missing origin is fine', /No Origin/, ['req.headers.origin !== origin', 'req.headers.origin && req.headers.origin !== origin']],
      ['only the same site', /blog\.shop\.test/, ['req.headers.origin !== origin', "!/^https:\\/\\/([a-z]+\\.)?shop\\.test$/.test(req.headers.origin ?? '')"]],
      ['only this route', /added later/, ["  app.use((req, res, next) => {\n    if (!READING", "  app.use('/transfer', (req, res, next) => {\n    if (!READING"]],
      ['GET still works', /link to/, ["app.post('/transfer'", "app.all('/transfer'"], ['const { to, amount } = req.body ?? {};', 'const { to, amount } = { ...req.query, ...req.body };']],
    ],
    other: [['the check after the login check', ["  app.get('/balance'", "  app.use((req, res, next) => (READING.has(req.method) || req.get('Origin') === origin ? next() : res.sendStatus(403)));\n\n  app.get('/balance'"], ["    if (!READING.has(req.method) && req.headers.origin !== origin) {\n      return res.status(403).json({ error: 'wrong origin' });\n    }\n", '']]],
  },
  'browser/cors-list': {
    wrong: [
      ['ends with', /looks similar/, ['!allowed.has(origin)', "!origin?.endsWith('app.shop.test') && !allowed.has(origin)"]],
      ['null is allowed', /"null"/, ['new Set(origins)', "new Set([...origins, 'null'])"]],
      ['no Vary', /Vary/, ["    res.vary('Origin');\n", '']],
      ['others are blocked', /normal answer/, ['if (!allowed.has(origin)) return next();', 'if (!allowed.has(origin)) return res.status(403).end();']],
      ['the preflight goes on', /PATCH with JSON/, ['return res.status(204).end();', '']],
    ],
    other: [['headers by setHeader, every OPTIONS answered', ["if (req.method === 'OPTIONS' && req.headers['access-control-request-method'])", "if (req.method === 'OPTIONS')"], ["methods.join(', ')", 'methods.join()']]],
  },
  'browser/three-contexts': {
    wrong: [
      ['quotes not escaped', /quote in the name/, ['/[&<>"\']/g', '/[&<>]/g']],
      ['the ampersand forgotten', /Tom &/, ['/[&<>"\']/g', '/[<>"\']/g']],
      ['the scheme by text', /isn’t http/, ["  try {\n    const url = new URL(address);\n    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : '#';\n  } catch {\n    return '#';\n  }", "  return address.startsWith('javascript:') ? '#' : address;"]],
      ['JSON as it is', /doesn’t end the script/, [".replace(/</g, '\\\\u003c')", '']],
      ['JSON with HTML escapes', /still has the original|still holds|doesn’t end/, ["JSON.stringify(value).replace(/</g, '\\\\u003c')", "JSON.stringify(value).replace(/</g, '&lt;')"]],
    ],
    other: [['numeric entities, and a data script', ["'&': '&amp;', '<': '&lt;'", "'&': '&#38;', '<': '&#x3c;'"], [".replace(/</g, '\\\\u003c')", ".replace(/[<>&]/g, (c) => `\\\\u00${c.charCodeAt(0).toString(16)}`)"]]],
  },
  'browser/content-policy': {
    wrong: [
      ['one nonce for all', /new for every response/, ['  return (req, res, next) => {\n    const nonce = randomBytes(16).toString(\'base64\');', "  const nonce = randomBytes(16).toString('base64');\n  return (req, res, next) => {"]],
      ['self is allowed too', /injected scripts/, ["`script-src 'nonce-${nonce}'`", "`script-src 'self' 'nonce-${nonce}'`"]],
      ['no frame-ancestors', /into a frame/, ['        "frame-ancestors \'none\'",\n', '']],
      ['a day of HSTS', /at least a year/, ['365 * 24', '24']],
    ],
    other: [['strict-dynamic, and default-src none', ["`script-src 'nonce-${nonce}'`", "`script-src 'nonce-${nonce}' 'strict-dynamic' 'unsafe-inline' https:`"], ['"default-src \'self\'"', '"default-src \'none\'"']]],
  },
  'server-side/sql-parameters': {
    wrong: [
      ['quotes doubled by hand, sort open', /unknown sort/, ["COLUMNS.includes(sort) ? sort : 'name'", 'sort']],
      ['the direction is open', /unknown direction/, ["direction === 'desc' ? 'DESC' : 'ASC'", 'direction']],
      ['a map that is a plain object', /unknown sort/, ["COLUMNS.includes(sort) ? sort : 'name'", "({ name: 'name', price: 'price', id: 'id' })[sort] ?? 'name'"]],
    ],
    other: [['named parameters and instr', ['name LIKE ?', 'instr(name, $text) > 0'], ['.all(`%${text}%`)', '.all({ $text: text })']]],
  },
  'server-side/operator-injection': {
    wrong: [
      ['only objects are refused', /number, an empty text|None of these/, ["typeof token !== 'string' || token === ''", "typeof token === 'object'"]],
      ['no body crashes', /No body/, ['req.body?.token', 'req.body.token']],
      ['made a text', /refused with 400/, ["    if (typeof token !== 'string' || token === '') {\n      return res.status(400).json({ error: 'token must be a text' });\n    }\n    const invite = await invites.findOne({ token });", '    const invite = await invites.findOne({ token: String(token) });']],
    ],
    other: [['a pattern', ["typeof token !== 'string' || token === ''", "!(typeof token === 'string' && /^[\\w-]+$/.test(token))"]]],
  },
  'server-side/fetch-a-url': {
    wrong: [
      ['a second lookup for the request', /address it has checked/, ['address: ips[0]', 'address: (await lookup(url.hostname))[0]']],
      ['only the first address', /one public and one private/, ['ips.some(isPrivate)', 'isPrivate(ips[0])'], ['address: ips[0]', 'address: ips.at(-1)']],
      ['redirects without an end', /endless redirect/, ["      if (hops >= MAX_REDIRECTS) throw new Error('Too many redirects');\n", '      if (hops >= 50) throw new Error();\n']],
      ['schemes not checked', /other schemes/, ["    if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('Only http and https');\n", '']],
    ],
    other: [['takes the first public address', ["if (!ips.length || ips.some(isPrivate)) throw new Error('This address is not public');", "const open = ips.filter((ip) => !isPrivate(ip));\n    if (open.length !== ips.length || !open.length) throw new Error('No');"], ['address: ips[0]', 'address: open[0]']]],
  },
  'server-side/return-to': {
    wrong: [
      ['two slashes only', /Backslashes/, ["  if (url.origin !== HOME) return '/';", "  if (value.startsWith('//') || !value.startsWith('/')) return '/';\n  return value;"], ["  if (typeof value !== 'string') return '/';", "  if (typeof value !== 'string') return '/';\n  if (value.startsWith(HOME)) return value.slice(HOME.length).startsWith('/') ? value.slice(HOME.length) : '/';"]],
      ['the path not looked at again', /turns into two slashes/, ["path.startsWith('//') ? '/' : path", 'path']],
      ['the host only', /Another site/, ['url.origin !== HOME', "url.host !== 'shop.test'"]],
    ],
    other: [['gives the full address', ["  return path.startsWith('//') ? '/' : path;", "  if (path.startsWith('//')) return '/';\n  return value.startsWith(HOME) ? url.href : path;"]]],
  },
  'abuse/login-guard': {
    wrong: [
      ['counted after the check', /Fifty parallel/, ['    pairs.add(pair);\n    addresses.add(ip);\n\n    if (!(await verify(account, password))) return { ok: false, status: 401 };\n    pairs.clear(pair);\n    addresses.takeBack(ip);', '    if (!(await verify(account, password))) {\n      pairs.add(pair);\n      addresses.add(ip);\n      return { ok: false, status: 401 };\n    }\n    pairs.clear(pair);']],
      ['the account alone', /on another address/, ['JSON.stringify([ip, account])', 'account']],
      ['no limit per address', /25 accounts/, ['Math.max(pairs.waitFor(pair), addresses.waitFor(ip))', 'pairs.waitFor(pair)']],
      ['a success counts for the address', /Thirty good/, ['    addresses.takeBack(ip);\n', '']],
      ['each refusal starts the time again', /600 seconds|After the window/, ['if (wait > 0) return', 'if (wait > 0) return pairs.clear(pair), Array.from({ length: pairLimit }, () => pairs.add(pair)),']],
    ],
    other: [['a success clears nothing of the address it did not add', ['entry && --entry.count <= 0', 'entry && (entry.count -= 1) < 1']]],
  },
  'abuse/totp': {
    wrong: [
      ['no zeros in front', /RFC 6238|six digits/, [".padStart(6, '0')", '']],
      ['a code works twice', /works once/, ['    lastStep = step;\n', '']],
      ['only the exact code is remembered', /step before is dead/, ['s > lastStep &&', 's !== lastStep &&']],
      ['no tolerance', /one before and the one after/, ['[now - 1, now, now + 1]', '[now]']],
      ['too much tolerance', /are not/, ['[now - 1, now, now + 1]', '[now - 2, now - 1, now, now + 1, now + 2]']],
    ],
    other: [['the bytes put together by hand', ['mac.readUInt32BE(offset) & 0x7fffffff', '((mac[offset] & 0x7f) << 24) | (mac[offset + 1] << 16) | (mac[offset + 2] << 8) | mac[offset + 3]']]],
  },
  'review/five-holes': {
    wrong: [
      ['the role from the body', /Attack 1/, ["role: 'member' };", "role: req.body?.role ?? 'member' };"]],
      ['the owner forgotten', /Attack 3/, ['WHERE id = ? AND owner_id = ?', 'WHERE id = ? AND ? > 0']],
      ['two slashes only', /Attack 4/, ['res.redirect(localPath(req.query.to))', "res.redirect(/^\\/(?!\\/)/.test(req.query.to ?? '/') ? String(req.query.to ?? '/') : '/')"]],
      ['the message still tells', /Attack 5/, ["{ error: 'something went wrong' }", '{ error: error.message }']],
    ],
    other: [['a taken address is a 409', ["    const { lastInsertRowid } = db", "    if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(user.email)) return res.status(409).json({ error: 'taken' });\n    const { lastInsertRowid } = db"]]],
  },
  'project/tokens': {
    wrong: [
      ['revoke only marks', /whole family/, ['if (row) await store.revokeFamily(row.family);', 'if (row) await store.markUsed(row.hash);'], ["        await store.revokeFamily(row.family);\n        throw new Error('Refresh token reused');", "        throw new Error('Refresh token reused');"]],
      ['the type is not checked', /Seven wrong/, ["        typ: 'at+jwt',\n", '']],
      ['an hour', /five minutes/, ['5 * 60;', '60 * 60;']],
    ],
    other: [['a claim more', ['new SignJWT({})', 'new SignJWT({ jti: randomUUID() })']]],
  },
  'project/login-service': {
    wrong: [
      ['the refresh token in the body too', /No script/, ['.json({ access })', '.json({ access, refresh })']],
      ['the dead cookie stays', /user comes second/, ['      res.clearCookie(COOKIE, FLAGS);\n      return', '      return']],
      ['logout forgets only here', /After the logout/, ['    if (req.cookies[COOKIE]) await tokens.revoke(req.cookies[COOKIE]);\n', '']],
      ['whose note?', /Somebody else’s note/, [', ownerId: req.userId', '']],
      ['values are not checked', /aren’t texts/, ['texts ? await checkPassword(email, password) : null', 'await checkPassword(email, password)']],
    ],
    other: [['Expires instead of Max-Age', ['maxAge: THIRTY_DAYS', 'expires: new Date(Date.now() + THIRTY_DAYS)']]],
  },
  'project/sign-in-with': {
    wrong: [
      ['a strict cookie for the way back', /Through the provider/, ["sameSite: 'lax', path", "sameSite: 'strict', path"]],
      ['the state is not compared', /before the token request/, ["    if (query.state !== tx.state) throw new Error('Wrong state');\n", '']],
      ['the nonce is not compared', /old nonce/, ["    if (payload.nonce !== tx.nonce) throw new Error('Wrong nonce');\n", '']],
      ['the transaction stays', /works once/, ['    pending.delete(id);\n', '']],
      ['no time limit', /11 minutes/, ['!tx || tx.expiresAt <= Date.now()', '!tx']],
      ['returnTo as it is', /never leads/, ['returnTo: localPath(req.query.returnTo)', "returnTo: String(req.query.returnTo ?? '/')"]],
      ['any email', /unverified address/, ['payload.email_verified === true ? payload.email : null', 'payload.email']],
    ],
    other: [['the scope with the profile', ["'openid email'", "'openid profile email'"]]],
  },
};

describe('wrong and alternative answers', { concurrency: 2 }, () => {
  before(startLab);
  after(() => runStep.stop());

  const change = (solution, changes) =>
    changes.reduce((code, [find, replace]) => {
      assert.equal(code.split(find).length, 2, `the text to change is there once: ${find}`);
      return code.replace(find, () => replace);
    }, solution);

  for (const [key, { wrong, other }] of Object.entries(ANSWERS)) {
    const step = loadStep(key);
    for (const [name, label, ...changes] of wrong)
      it(`${key}: ${name} is red`, async () => {
        const r = await runStep(step, change(step.solution, changes));
        const red = r.checks.filter((c) => !c.ok);
        assert.ok(red.some((c) => label.test(c.label)), `red: ${red.map((c) => `${c.label}: ${c.message}`).join(' | ') || 'nothing'}`);
      });
    for (const [name, ...changes] of other)
      it(`${key}: ${name} is green`, async () => {
        const r = await runStep(step, change(step.solution, changes));
        assert.deepEqual(r.checks.filter((c) => !c.ok).map((c) => `${c.label}: ${c.message}`), []);
      });
  }

  it('covers every code step', () => {
    const steps = readdirSync(join(root, 'lessons')).flatMap((lesson) => {
      const text = readFileSync(join(root, 'lessons', lesson, 'lesson.md'), 'utf8');
      return [...text.matchAll(/^## step ([\w-]+)\n[\s\S]*?^kind: (\w+)/gm)]
        .filter((m) => m[2] === 'code')
        .map((m) => `${lesson.slice(3)}/${m[1]}`);
    });
    assert.deepEqual(Object.keys(ANSWERS).sort(), steps.sort());
  });
});
