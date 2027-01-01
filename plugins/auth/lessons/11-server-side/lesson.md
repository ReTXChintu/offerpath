---
id: server-side
title: "Attacks on the server: injection, SSRF, redirects"
order: 11
minutes: 30
interviewWeight: 3
topics: [sql injection, nosql injection, ssrf, open redirect]
---

## step sql-parameters
title: SQL injection, and the part placeholders can't do
kind: code
lang: javascript
check: script
minutes: 8

### concept
Injection happens when **data and code travel in one text**. Build SQL by joining strings, and a name with a quote becomes a part of the statement:

```text
SELECT * FROM products WHERE name = '' UNION SELECT email, password_hash FROM users --'
```

A **parameter** keeps them apart. The database gets the statement with a gap in it and, separately, the value. The value is never read as SQL, whatever is in it.

```js
db.prepare('SELECT * FROM books WHERE author = ?').all(author);
```

Escaping quotes by hand is not the same: you will miss a case.

The question that shows experience: *what can't be a parameter?* **Names**: a table, a column, `ASC` or `DESC`. A placeholder is a value, so `ORDER BY ?` sorts by a constant text. For those, compare the input with a **list you wrote** and take your own text.

An ORM uses parameters for you, until somebody uses its raw query function with a template string.

A second line of defence: the application's database account should not be able to drop tables or read what it doesn't need.

### interview
I use parameterised queries everywhere, so input is never parsed as SQL. Placeholders only work for values: for a dynamic sort column or direction I map the input to an allow-list. ORMs are safe by default, but raw queries with string interpolation bring the bug back. And the database user has only the rights the app needs, to limit the damage.

### task
Fix `searchProducts(db, { text, sort, direction })`. `db` is a SQLite database (`db.prepare(sql).all(...values)`), with the table `products (id, name, price, hidden)`.

- find products whose name contains `text` and that aren't hidden. Any text is allowed: `O'Neill` is a name;
- `sort` is `name`, `price` or `id`; anything else means `name`;
- `direction` is `asc` or `desc`; anything else means `asc`.

### hints
1. Three values from outside go into the statement. Which of them is a value for the database, and which are parts of the language?
2. The percent signs of the LIKE pattern belong to the value, so put them around the text before you hand it over.
3. For the column, look the input up in a set of your own names. If you use a plain object as a map, remember that it also "has" names like "constructor".

### why
The attack text was simply looked for as a name, and found nothing. Did you notice that the sort parameter was open as well? It is the place where projects that use parameters "everywhere" still get hit.

## step operator-injection
title: Injection without quotes
kind: code
lang: javascript
check: script
minutes: 6

### concept
MongoDB queries are objects, so there is no string to break out of. But look at what a JSON body can be:

```js
// the request:  { "pin": { "$ne": "x" } }
await lockers.findOne({ pin: req.body.pin });
// the query:    { pin: { $ne: 'x' } }   → the first locker whose pin is not "x"
```

The attacker sent an **operator** where you expected a text. `$gt`, `$regex` and `$in` work as well, and with `$regex` they can find a secret letter by letter.

The cure is the same as in every injection: make sure that data stays data. **Validate the type** at the border, before the value reaches a query: with a schema (zod, JSON Schema), or a simple `typeof`. Mongoose converts to the schema's type, and its option `sanitizeFilter` wraps operators. Don't rely on it alone.

The same surprise waits in query strings: with some parsers `?pin[$ne]=x` becomes an object.

### interview
NoSQL injection means the client sends an object where I expect a string, for example a $ne operator in a JSON body, and it becomes a part of my query. I validate the body with a schema at the edge, so a token is a string of a certain length and nothing else. Every value from a request has a type I must check, also in JavaScript.

### task
`POST /invites/accept` takes `{ "token": "…" }` and lets the person join. Fix `createApp({ invites })`. `invites` is a MongoDB collection: `await invites.findOne(filter)`.

- a right token: 200 with `{ team }`;
- a token that is a text but matches nothing: **404**;
- anything that isn't a non-empty text (an object, a list, a number, nothing, no body at all): **400**, and no query is made.

### hints
1. What can `token` be, if the sender writes the JSON by hand?
2. Check the type before the query, and answer at once if it is wrong.
3. Without a JSON body, Express 5 leaves the body undefined. Reading a field of it would throw.

### why
Two lines at the border. In a larger API you would use a schema for each body, and the handler would only ever see checked values.

## step fetch-a-url
title: "SSRF: your server as a messenger"
kind: code
lang: javascript
check: script
minutes: 10

### concept
"Paste a link and we show a preview." Now your server fetches addresses that strangers choose, from **inside** your network: that is **SSRF** (server-side request forgery). From there it reaches what they can't:

- `http://localhost:9200`, your database and admin pages;
- `http://10.0.0.5/`, other machines in the private network;
- `http://169.254.169.254/`, the **metadata service** of a cloud machine, which hands out credentials.

A list of bad names fails: `127.0.0.1` is also `2130706433`, `0x7f.1`, `[::1]`, or any domain that someone points to it. So:

1. allow only `http:` and `https:`;
2. **resolve the name, and check the address**, not the text;
3. connect to **the address you checked**. If you look the name up a second time, its owner can answer something else (**DNS rebinding**);
4. a **redirect** is a new address: the same checks again, and only a few hops.

Best of all is an allow-list, if you know the hosts (webhooks to one partner). And put the fetcher in a network that can't reach anything private.

### interview
SSRF makes my server send requests the attacker can't send, for example to the cloud metadata address. I allow only http and https, resolve the host, block private, loopback and link-local ranges for IPv4 and IPv6, and connect to exactly the address I checked, because of DNS rebinding. Redirects go through the same check. If the targets are known, I use an allow-list, and the network should block it as well.

### task
Finish `createPreview({ lookup, request })`. It returns `preview(address)`, which resolves with the `<title>` of a page, or rejects.

- `await lookup(host)` gives a list of IP addresses; for a host that is an IP address already, that address;
- `await request({ url, address })` connects to `address`, sends the request for `url`, and gives `{ status, headers, body }`. It never follows a redirect;
- reject addresses that aren't `http:` or `https:`, and hosts where **any** of the addresses is private. `isPrivate(ip)` is ready to use;
- follow up to **3** redirects (`headers.location`), each with the same checks.

### hints
1. The check in the starter looks at the text of the address. Move it to where you know the IP.
2. Look up once, check every address in the answer, and give one of them to the request.
3. A redirect may be relative, so resolve it against the address it came from. Then it goes through the very same path as the first one: a loop, or the function calling itself with a counter.

### why
The host `rebind.evil.test` gave a public address at the first question and `127.0.0.1` at the second. You asked only once, and connected to that. In Node you can do this for real with the `lookup` option of `http.request`, or with an `Agent` of `undici` that has its own `connect`.

## step return-to
title: "Open redirect: back to where?"
kind: code
lang: javascript
check: script
minutes: 6

### concept
`/login?returnTo=/orders/17` brings the user back after the login. If you redirect to whatever is in there, `returnTo=https://sh0p.test/login` sends them from **your** real login page to a copy that says "Wrong password, try again". The link in the mail really was yours. In OAuth, an open redirect can also carry codes and tokens away.

Checking that it begins with a slash is not enough. Browsers are generous when they read an address:

| Text | Where the browser goes |
|---|---|
| `/orders` | your site |
| `//evil.test` | `https://evil.test` |
| `/\evil.test` | `https://evil.test`: a backslash counts as a slash |
| `/<tab>/evil.test` | `https://evil.test`: tabs are dropped |

So don't imitate the browser with a regex. Use the **same parser** (`URL`), resolve the text against your own origin, and look at where it ends up. Then use the parsed result, not the original text.

### interview
An open redirect lets a phishing link start on my real domain. I accept only targets on my own origin: I parse the value with the URL class against my base address, compare the origin, and redirect to the path of the parsed result. Checking for a leading slash fails for //evil.com and for backslashes. If there are only a few targets, I'd use names from an allow-list instead of addresses.

### task
Write `safeReturnTo(value)`. It gives a text for `res.redirect()`:

- for a place on `https://shop.test`: its path, with the query and the hash, such as `/orders?page=2#latest`. The full address `https://shop.test/orders` is fine too;
- for everything else, also a missing value or a list: `/`.

### hints
1. The starter looks at the first character. Which rows of the table does that miss?
2. Give the value and your own address to the URL class. The result has an origin you can compare.
3. A text the class can't read throws. And the pathname of the result can itself begin with two slashes, so look at your answer once more.

### why
You let the parser decide where the address leads, and returned only the parts after the host. Did the last case, `/.//evil.test`, surprise you? Its path is `//evil.test`, which on its own means another host again.
