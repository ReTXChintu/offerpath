---
id: review
title: Secrets, and reviewing code for security
order: 13
minutes: 20
interviewWeight: 3
topics: [secrets management, security code review, owasp top 10]
---

## step leaked-key
title: The key is on GitHub
kind: predict
minutes: 5
answer: 1

### concept
A **secret** is anything that opens a door by itself: database passwords, API keys, signing keys. Where it lives:

- **Not in the code**, and not in a Docker image: every layer can be read, also a deleted one.
- **Not in the browser**: everything in the front-end bundle is public, whatever the variable is called.
- `.env` files are for your own computer, and in `.gitignore`.
- On servers: a **secret manager** (Vault, AWS Secrets Manager, your platform's own), or secrets that the platform puts into the environment at the start.
- Best is **no long-lived secret**: the workload proves who it is and gets a credential for an hour (cloud IAM roles; GitHub Actions with OIDC).

Give each service its **own** secret with the smallest rights, so that you can see who used it, and replace one without stopping the others. Practise replacing it: a secret that nobody dares to change is a problem of its own.

Secrets also leak through **logs**, error messages, crash reports and tickets. Take out `authorization`, `cookie`, `password` and tokens in the logger itself, not in each call.

### interview
Secrets come from a secret manager or the platform at runtime, never from the repository or the image, with one secret per service and minimal rights. If one leaks, I revoke and replace it first and clean up afterwards, because bots find keys in public repositories within minutes. Then I look at the logs for its use, and add secret scanning before the push so that it doesn't happen again.

### task
Ten minutes ago a colleague pushed a commit with your payment provider's **live** API key to a public repository. They ask for help. What do you do **first**?

### choices
1. Remove the commit from the history with a force push, so that nobody finds it.
2. Revoke the key at the provider, put a new one into the secret store and restart the service.
3. Make the repository private, and watch the provider's log for strange payments.
4. Add the file to `.gitignore` and delete the key in a new commit.

### why
The key is out. Bots read new public commits all the time, and forks, caches and clones keep what you delete. Only revoking makes the copy worthless. **After that**: check what the key was used for since the push, tell the people who need to know, clean the history, and switch on push protection.

## step five-holes
title: A review with five holes
kind: code
lang: javascript
check: script
minutes: 15

### concept
"Here is some code. What do you see?" is a popular interview task. Don't read from top to bottom and hope. Take a route through it, and say aloud what you look for:

1. **Entrances**: every route, and every value that comes from outside: body, query, params, headers.
2. **Who?** Is each route behind the login? Which one was forgotten?
3. **Whose?** For each id from outside: is the owner a part of the query?
4. **Where does it go?** Follow each value to its end: SQL, HTML, a file path, a redirect, a command, an outgoing request.
5. **Which fields?** A whole body that is copied into an object.
6. **What goes out?** Too many columns, error messages, stack traces, logs.
7. **Secrets**: keys in the code, comparisons, random values.

Then **order** your findings: how bad, how easy, and for each one a concrete example and the fix. "An attacker can read every note by counting up the id. The fix is the owner in the WHERE clause" is worth more than ten style remarks. Say what is good, too.

### interview
I go through the entry points first, then ask for each route: is the caller authenticated, does the query contain the owner, and where does each input end up. Then I look at what goes out, errors and extra fields, and at secrets. I report by impact, with an example of the attack and a small fix. What I miss in reviews I try to turn into a test or a lint rule.

### task
This notes API works, and its tests are green. It has **five holes**. Find and close them, and leave the normal behaviour as it is:

- `POST /signup` makes a new user with the role `member` and answers `{ id, email, role }`;
- `GET /notes?tag=…` lists the caller's notes with that tag, `GET /notes/:id` shows one of them;
- `GET /continue?to=…` sends the caller to a page of this site;
- an unexpected error is a 500 with `{ error: 'something went wrong' }`.

`db` is a SQLite database (`prepare(sql).get(…)`, `.all(…)`, `.run(…)`).

### hints
1. Take the list from the idea above and go through it with each of the routes. Each hole is one you have closed before in this lab.
2. Signup copies something it shouldn't. One query mixes text and SQL. One query forgets a question. One answer sends people away. One answer says too much.
3. For the redirect, remember that a check of the first character isn't enough.

### why
None of the holes would have been found by a test for the normal case. That is the point of a security review: you ask what else the code does. Keep the attacks from the checks as tests, and they can't come back.
