---
id: sessions
title: Sessions and cookies
order: 3
minutes: 19
interviewWeight: 3
topics: [session management, cookies, session fixation, authentication]
---

## step session-cookie
title: A cookie worth stealing
kind: code
lang: javascript
check: script
minutes: 9

### concept
After the login, the browser needs something to show with each request. With a **server session**, that is a random id in a cookie, and the server looks up the rest. Whoever has the id *is* the user, so the cookie's attributes matter:

| Attribute | Stops |
|---|---|
| `HttpOnly` | scripts reading it, so an XSS can't carry the id away |
| `Secure` | sending it over plain HTTP, where a network can read it |
| `SameSite=Lax` | sending it with a form or a fetch from **another site** |
| `Path=/`, no `Domain` | nothing by itself, but without `Domain` the cookie stays on this host |

`SameSite` has three values. **Strict**: never with a request that comes from another site, so somebody who clicks a link in a mail arrives signed out. **Lax**: only when the user *goes* there (a normal link). **None**: always, which needs `Secure`.

A name that starts with **`__Host-`** makes the browser enforce it: it refuses such a cookie unless it is `Secure`, has `Path=/` and no `Domain`. So another subdomain can't plant one.

And the value must be a random id. A cookie that says `user=17` is a request to try `user=18`.

### interview
A session cookie holds a random id of at least 128 bits, and the data stays on the server. I set HttpOnly so that a script can't read it, Secure so that it never travels over plain HTTP, and SameSite=Lax, so other sites can't send it with a form but a normal link still works. With the __Host- prefix the browser also refuses a version set by a subdomain. HttpOnly doesn't stop XSS: a script in the page can still act as the user, but it can't take the session away.

### task
`createApp({ checkPassword, sessions })` signs people in with `POST /login` (JSON: `email`, `password`) and shows them at `GET /me`. Its cookie holds the user's id. Fix it:

- on success, make a random id, keep `id → { userId }` in `sessions` (a `Map`), and set a cookie named `__Host-sid` that scripts can't read, that never leaves HTTPS, and that isn't sent when another site posts a form;
- somebody who clicks a link in a mail must still be signed in;
- `GET /me` answers `{ userId }`, or 401 for an unknown id.

`cookie-parser` is there, so `req.cookies` works.

### hints
1. What can a visitor do with today's cookie, using only the browser's developer tools?
2. `node:crypto` gives you random bytes, and `base64url` turns them into text that is safe in a cookie. The Map connects the id with the user.
3. The `__Host-` name has three conditions. If one is missing, the browser silently drops the cookie, and the next request looks signed out.
4. Two values of SameSite block a foreign form. Only one of them lets the link in the mail through.

### why
The browser in the checks stored your cookie only because all conditions of `__Host-` were met. When a cookie "doesn't arrive", look at the browser's list of blocked cookies first: it names the reason.

## step new-id-at-login
title: A new id at login, no id after logout
kind: code
lang: javascript
check: script
minutes: 10

### concept
**Session fixation** turns the theft around. The attacker doesn't steal your id, they *give* you one:

1. The attacker opens the shop and gets the session id `abc`.
2. They make your browser use `abc`: a cookie planted from a weak subdomain, a link in old frameworks that take the id from the URL.
3. You sign in. The server writes "user: you" into session `abc`.
4. The attacker still has `abc`.

Two rules close it:

- **Never adopt an id you didn't make.** An unknown id from a cookie is worth nothing: start a new session with a new id.
- **Change the id whenever the rights change**: at login, and also when somebody becomes an admin or passes a second factor. Keep the data (the basket), drop the old id.

And **logout** must end the session **on the server**. Clearing the cookie only makes this browser forget. A copy of the id would go on working.

Sessions also end by themselves, with two limits: an **idle** limit (30 minutes without a request) and an **absolute** one (12 hours, however busy), so that a stolen id doesn't live for ever.

### interview
Fixation means the attacker plants a session id they already know and waits for me to sign in with it. The fix is to issue a new session id at login and at every change of rights, and never to accept an id the server didn't create. Logout deletes the session on the server, not only the cookie. I also set an idle timeout and an absolute one.

### task
This shop keeps a basket for visitors who haven't signed in yet. Fix `createApp({ checkPassword, sessions })`:

- an id the server doesn't know is never used: the visitor gets a new session with a new id;
- a login moves the session to a **new id**. The basket comes along and the old id is dead;
- `POST /logout` deletes the session on the server and clears the cookie.

### hints
1. Follow one id through the code. Who chose it, and what is it worth after the login?
2. There is already a function that makes a new session and sets its cookie. The login can use it too, if it can hand over what was in the old session.
3. Two things have to disappear at logout. Which one of them can an attacker with a copy of the id still use?
4. A browser removes a cookie only when the clearing one has the same path and flags as the original.

### why
The attacker's copy of the id now points to nothing. Express applications often use `express-session`, where this is `req.session.regenerate()` at login and `req.session.destroy()` at logout. The first one is what people forget.
