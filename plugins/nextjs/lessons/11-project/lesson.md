---
id: project
title: "Project: a jobs section"
order: 11
minutes: 24
interviewWeight: 2
project: true
topics: [nextjs, app router, isr, server actions, useactionstate, proxy, notfound]
---

## concept
Put it all together in `app/exercises/27-final/`: a small jobs section with an ISR list page, a detail page with a real 404, a validated form that posts through a Server Action, and an admin page guarded by the proxy. The data helpers are in `jobs-store.ts` (an in-memory store: it resets when the dev server restarts), and `/exercises/27-final/api/jobs` shows the jobs as JSON.

## interview
This mini project uses the main App Router features together: an ISR list page, a dynamic detail page with notFound, a validated Server Action with useActionState that revalidates the list and redirects, and an optimistic auth gate in proxy.ts.

## step jobs-list
title: The list page (ISR)
kind: code
lang: tsx
check: script
minutes: 5

### concept
The list rarely changes, so it can be **static and rebuilt in the background**: `export const revalidate = 60` (the classic model's ISR). When someone posts a job, the action calls `revalidatePath` so the list updates at once instead of waiting a minute.

Each item links to its detail page with `<Link>`, so moving between them is a client-side navigation.

### interview
The list page is ISR with revalidate 60, so it's served static and refreshed in the background, and my Server Action calls revalidatePath after a new job so it updates at once. The links use next/link for client-side navigation with prefetching.

### task
`jobs/page.tsx`:

1. Make it ISR, rebuilt at most every **60** seconds.
2. Render every job from `listJobs()` as a `Link` to `/exercises/27-final/jobs/{id}` with the job's title, each in an `<li>` inside `<ul data-testid="job-list">`.

### hints
1. ISR is one exported constant. Which component makes a client-side link, and how do you build each job's URL?
2. Export a revalidate constant with 60. Import Link from next/link and map the jobs to li elements with a key, each holding a Link whose href is the jobs path plus the job's id and whose text is the title, inside the list with the test id.

## step job-detail
title: The detail page with notFound()
kind: code
lang: tsx
check: script
minutes: 4

### concept
A dynamic segment `[id]` with `params` as a Promise, the data loaded on the server, and `notFound()` for a missing job, so the status is a real 404.

### interview
The detail page awaits params, loads the job on the server and calls notFound when it's missing, which gives a real 404 status instead of a 200 with an error text.

### task
`jobs/[id]/page.tsx`: await `params`, load the job with `getJob(id)`, call `notFound()` when it is missing, else render `<h1>{title}</h1>` and `<p>{company}</p>`.

### hints
1. You did each part in earlier lessons: awaiting params and the function that gives a 404. In what order do they come?
2. Read id from the awaited params, await getJob with it, call notFound from next/navigation when the result is undefined, and return an article with the title in an h1 and the company in a p.

## step new-job
title: A validated form with a Server Action
kind: code
lang: tsx
check: script
minutes: 8

### concept
The form posts to a Server Action through **`useActionState`**, so the server validates and returns the error to show. After a valid save, the action calls `revalidatePath` for the list and then **`redirect`** (303 from an action). `redirect` throws, so call it **after** saving and outside any `try`/`catch`.

### interview
The form uses useActionState with a Server Action that validates on the server and returns the error as state. On success it saves, revalidates the list path and redirects with a 303; redirect throws, so it comes last and never inside a try/catch.

### task
1. `jobs/actions.ts` → `createJob(prev, formData)`: read and trim `title` and `company`. A title shorter than 3 characters returns `{ error: "Title must be at least 3 characters" }`; an empty company returns `{ error: "Company is required" }`. Otherwise `await addJob({ title, company })`, call `revalidatePath("/exercises/27-final/jobs")`, then redirect to `/exercises/27-final/jobs`.
2. `jobs/new/NewJobForm.tsx`: `useActionState(createJob, {})`, the returned action on the form, the button disabled while pending, and `state.error` in `<p role="alert">`.

### hints
1. The action validates first and returns early with an error object; only a valid job reaches the save. What has to come last in the action, and why?
2. In the action, read both fields with get, turn them into trimmed strings, return each error object for its case, then await addJob, call revalidatePath and finally redirect, both imported from next. In the form, import useActionState, use its action and pending values, and render the alert paragraph when state has an error.

## step admin-gate
title: An admin gate in proxy.ts
kind: code
lang: ts
check: script
minutes: 5

### concept
The proxy can do a fast, **optimistic** auth check before the page runs: no `role=admin` cookie, no admin page. Read cookies with `request.cookies.get("name")?.value`, and add the path to `config.matcher` so the proxy runs for it at all.

It is optimistic because a cookie value alone proves nothing: the page or the data layer must check the user again.

### interview
I put an optimistic gate in proxy.ts: it reads the cookie and redirects early when the role is missing, with the admin path in the matcher. The real check is repeated in the data access layer, since the proxy alone isn't a security boundary.

### task
`proxy.ts` already has lesson 8's part. Add the project's gate:

1. Add `/exercises/27-final/admin/:path*` to the matcher.
2. For paths under `/exercises/27-final/admin`, when the cookie `role` isn't `admin`, redirect to `/exercises/27-final/login`.

The login page has a "Login as admin" button that sets the cookie.

### hints
1. Two changes: one in the config at the bottom, one in the function. Where do request cookies live on a NextRequest?
2. Add the admin pattern to the matcher array. In the function, when the pathname starts with the admin path and the value of the role cookie from request.cookies is not "admin", return a redirect to a new URL with the login path and request.url.
