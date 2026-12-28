---
id: proxy-and-auth
title: proxy.ts, cookies and protected pages
order: 8
minutes: 16
interviewWeight: 3
topics: [nextjs, proxy, middleware, cookies, auth, session]
---

## step proxy
title: proxy.ts (formerly middleware.ts)
kind: code
lang: ts
check: script
minutes: 6

### concept
**Next.js 16 renamed `middleware.ts` to `proxy.ts`**, and the function from `middleware` to `proxy`. Same idea: code that runs **before** a request reaches a page or a route handler. There is one `proxy.ts` per project, in its root, and it runs on the **Node.js runtime**.

```ts
import { NextResponse, type NextRequest } from "next/server";

export function proxy(request: NextRequest) {
  if (request.nextUrl.pathname === "/shop/old-sale") {
    return NextResponse.redirect(new URL("/shop/sale", request.url));   // 307
  }
  const response = NextResponse.next();          // continue
  response.headers.set("x-region", "eu");
  return response;
}

export const config = { matcher: ["/shop/:path*"] };
```

- `NextResponse.next()` continues, `.redirect()` sends elsewhere, `.rewrite()` shows another URL's content under the same address.
- `config.matcher` limits which paths run it: keep it tight.
- Use it for redirects and rewrites, headers, quick auth checks, A/B tests and i18n. Not for slow work, and not as the only security check.

### interview
In Next 16 middleware is renamed to proxy.ts with a proxy function, and it runs on Node.js before routing. I use it for redirects, rewrites, headers and optimistic auth checks, limited with a matcher, but the real authorization still happens next to the data, because the proxy should stay fast and isn't a security boundary on its own.

### task
In `proxy.ts` (the project root), the matcher already covers `/exercises/18-proxy/:path*`.

1. Redirect `/exercises/18-proxy/old-blog` to `/exercises/18-proxy/blog`.
2. For every other `/exercises/18-proxy/...` request, continue and set the response header `x-playground: proxy-was-here`.

### hints
1. You read the path from the request's nextUrl. Which NextResponse method continues the request, and which one sends the browser elsewhere?
2. If the pathname equals the old blog path, return a redirect to a new URL built from the blog path and request.url. Otherwise, when the path starts with the exercise prefix, create the continue response, set the header on its headers and return it.

## step login-cookie
title: Set an httpOnly session cookie
kind: code
lang: ts
check: script
minutes: 5

### concept
`cookies()` from `next/headers` is **async** since Next 15: `const store = await cookies()`.

- You can **read** cookies in Server Components, Server Actions and route handlers.
- You can **set or delete** them only in **Server Actions and route handlers**, not while a page renders.

A simple session: on login, set an **`httpOnly`** cookie (browser JavaScript can't read it), `secure` in production, `sameSite: "lax"`:

```ts
"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

export async function signIn(formData: FormData) {
  const token = await createSession(formData);
  (await cookies()).set("sid", token, { httpOnly: true, sameSite: "lax", path: "/", secure: true });
  redirect("/me");
}
```

Real apps **sign or encrypt** the cookie (jose, iron-session, Auth.js); never trust a plain value as an identity.

### interview
I set the session in an httpOnly, secure, sameSite cookie from a Server Action or a route handler, because a page can't set cookies while it renders. cookies() is async since Next 15. In production the value is signed or encrypted, never a plain user name.

### task
In `app/exercises/19-auth/actions.ts`:

- `login(formData)`: read `username` (trimmed); empty means return. Set the cookie `session` to it with `httpOnly: true`, `sameSite: "lax"`, `path: "/"`, then redirect to `/exercises/19-auth/account`.
- `logout()`: delete the `session` cookie and redirect to `/exercises/19-auth/login`.

### hints
1. Both functions need the cookie store, which you get by awaiting a function from next/headers. Which function sends the user to another page after an action?
2. In login, read and trim the field, return early if it is empty, then call set on the awaited cookies with the name, the value and the options, and redirect to the account page. In logout, call delete with the cookie name, then redirect to the login page.

## step protect-page
title: Protect a page on the server
kind: code
lang: tsx
check: script
minutes: 4

### concept
Protect a page by reading the session on the **server** and redirecting when it is missing:

```tsx
const sid = (await cookies()).get("sid")?.value;
if (!sid) redirect("/login");
```

Reading `cookies()` makes the route **dynamic** (it depends on the request).

Auth works in layers: the proxy is fast and **optimistic** (is there a cookie at all?), the page or layout redirects, and a **Data Access Layer** checks the user again before every read or write, including inside Server Actions. A check only in a layout isn't enough: layouts don't re-render on every navigation.

### interview
I check the session on the server in the page and redirect when it's missing; reading cookies makes the route dynamic. On top of that the proxy does a fast optimistic check, and the real authorization happens in a data access layer before every data read or mutation.

### task
`account/page.tsx`: read the `session` cookie. Without it, redirect to `/exercises/19-auth/login`. With it, show `<h1>Welcome, {session}</h1>` (keep the log out form).

### hints
1. The page must be async to read cookies. What do you call when there is no value?
2. Await cookies from next/headers, get "session" and read its value. If it is missing, call redirect from next/navigation with the login path; otherwise render the heading with the name above the form.
