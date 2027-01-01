---
id: nginx
title: Nginx as a reverse proxy
order: 12
minutes: 16
interviewWeight: 2
topics: [nginx, reverse proxy, location, proxy_pass, static files, 502]
---

## step which-location
title: "Predict: which location answers?"
kind: predict
minutes: 5
answer: 2

### concept
A **reverse proxy** stands in front of your app. It takes the connections from outside, handles TLS, serves static files, compresses, and passes the rest on. The app listens only on 127.0.0.1, and you can have several copies of it behind one address (`upstream`).

The configuration is made of blocks. A `server` block is chosen by port and host name, then one `location` by the path:

| Form | Meaning |
|---|---|
| `location = /health` | exactly this path: wins at once |
| `location ^~ /assets/` | starts with this; then no regular expressions are tried |
| `location ~ \.php$`, `~* \.(png\|jpg)$` | a regular expression (`~*` ignores case): the **first** in the file that fits |
| `location /api/` | starts with this: the **longest** one that fits |
| `location /` | everything else |

The order: an exact match wins. Otherwise nginx remembers the longest prefix, then tries the regular expressions in the order of the file. If one fits, it wins over the prefix (unless that had `^~`); if none fits, the prefix is used. For prefixes, the order in the file doesn't matter.

After each change: `sudo nginx -t` tests the files, `sudo systemctl reload nginx` takes them over without dropping a connection.

### interview
Nginx takes an exact match first. Otherwise it finds the longest matching prefix, then checks the regular expressions in file order, and the first regex that matches beats the prefix, unless the prefix has the caret-tilde. The order of plain prefix locations doesn't matter. I always run nginx -t before a reload.

### task
Which block answers `GET /assets/logo.png`?

```
location / {                     # A
    proxy_pass http://127.0.0.1:3000;
}
location /assets/ {              # B
    root /srv/shop/public;
}
location ~* \.(png|jpg)$ {       # C
    root /srv/images;
}
```

### choices
1. A, because it comes first in the file
2. B, because it is the longest prefix that fits
3. C, because a regular expression that fits wins over a normal prefix
4. Nginx doesn't start: two locations fit the same path

### why
The longest prefix is B, and nginx remembers it. Then it tries the regular expressions, and C fits, so C wins. The file is looked for in `/srv/images/assets/logo.png`, and the result is a surprising 404. With `location ^~ /assets/`, B would win.

## step assets-and-app
title: Static files from nginx, the rest from the app
kind: code
lang: shell
check: script
minutes: 11

### concept
```
location /assets/ {
    root /srv/shop/public;      # the file is root + the whole path: /srv/shop/public/assets/app.js
    expires 30d;                # sends Expires and Cache-Control: max-age=…
}
location /img/ {
    alias /srv/images/;         # alias replaces the location part: /img/a.png -> /srv/images/a.png
}
```

`root` **adds** the full path, `alias` **replaces** the matched part. Mixing them up is the most common 404.

The app sees every request coming from 127.0.0.1. So the proxy tells it the truth in headers:

```
proxy_set_header Host $host;
proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
proxy_set_header X-Forwarded-Proto $scheme;
```

In Express, `app.set('trust proxy', 1)` makes `req.ip` and `req.secure` use them.

`proxy_pass http://127.0.0.1:3000;` passes the path on **as it is**. With a slash or a path at the end, `proxy_pass http://127.0.0.1:3000/;`, the part that the location matched is cut off.

Two errors to tell apart: **502 Bad Gateway** means the app refused or broke the connection (it is down, or on another port); **504 Gateway Timeout** means it took longer than `proxy_read_timeout`, 60 seconds by default. `/var/log/nginx/error.log` has the reason. WebSockets need `proxy_http_version 1.1` and the `Upgrade` headers.

### interview
I let nginx serve the static files with long cache times and proxy the rest to the app on localhost. Root appends the full URI, alias replaces the location part. I pass Host, X-Forwarded-For and X-Forwarded-Proto on, and tell Express to trust the proxy. A 502 means nginx can't talk to the app, a 504 that the app was too slow, and the nginx error log says which upstream it was.

### task
The editor is the site's file, `/etc/nginx/sites-available/shop`. Change it:

1. everything below `/assets/` comes directly from the folder `/srv/shop/public/assets`, and browsers may keep it for **30 days** (`/assets/app.js` is the file `/srv/shop/public/assets/app.js`);
2. `/old-orders` sends the browser on to `/orders`, with the status **301**;
3. everything else goes to the app as before, **with the client's address** in `X-Forwarded-For`.

The check tests the file, reloads nginx and sends requests, one of them from `backup-1`.

### hints
1. Add two more location blocks. For the first, think about what root adds to the path.
2. For the second, nginx has a directive that answers at once with a status and an address.
3. Something is missing in the block for the app: without it, the app thinks that every client is this machine.
