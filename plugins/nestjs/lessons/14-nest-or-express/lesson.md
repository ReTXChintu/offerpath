---
id: nest-or-express
title: Nest or plain Express?
order: 14
minutes: 7
interviewWeight: 2
topics: [nestjs, nestjs vs express]
---

## step same-server
title: What is still Express underneath
kind: predict
minutes: 3
answer: 1

### concept
Nest is not another HTTP server. By default it creates an **Express** app and registers your routes on it (`@nestjs/platform-fastify` swaps in Fastify). What you know about Express goes on working, under another name:

| Express | Nest |
|---|---|
| `express.Router()` with paths | `@Controller()` with `@Get()`, `@Post()` |
| `require` or `import` of a service | constructor injection |
| auth middleware | guard |
| a validation middleware with a schema | pipe and DTO |
| wrapping `res.json` | interceptor |
| `app.use((err, req, res, next) => …)` | exception filter |
| your own folder rules | modules |

Two habits to change: a handler **returns** its answer instead of calling `res.json`, and once you inject `@Res()`, Nest steps back and you have to answer yourself (or use `passthrough: true`).

Speed is about the same: injection happens at start, and each request passes through a few more functions. Request-scoped providers are the exception.

### interview
Nest is an application framework on top of an HTTP server, Express by default or Fastify. Express gives me routing and middleware; Nest adds dependency injection, module boundaries, and separate places for auth, validation, response mapping and errors. Existing Express middleware still works, because it is Express underneath.

### task
You move an Express app to Nest with the default platform. It uses `helmet()` and a middleware of your own that sets `req.requestId`. What has to happen to these two?

### choices
1. Both have to be rewritten as guards, because Nest has no middleware
2. Nothing: `app.use(helmet())` works in `main.ts`, and your own can be registered the same way, or as a Nest middleware when it needs injection
3. They need `@nestjs/platform-fastify`, which can run Express middleware
4. They work, but only on routes that take `@Req()` and `@Res()`

### why
`app` is a wrapper around a real Express app, so `app.use` takes any Express middleware. Turn your own one into a class with `NestMiddleware` only when it needs something from the container.

## step too-much
title: When Nest is too much
kind: predict
minutes: 4
answer: 0

### concept
What Nest costs: decorators and metadata to learn, a build step that has to emit them, more files for each feature, some start-up time for scanning and building the container, and errors from the container when the wiring is wrong.

What it buys: **the same structure everywhere**. That pays off when

- several people work on the code, or people come and go;
- the app has many features with shared rules (auth, validation, errors);
- the same logic is used from HTTP, a queue and a cron job;
- tests need to swap parts often.

It doesn't pay off for a small thing with one job. A function with one endpoint, a webhook receiver or a prototype for next week is easier to read as 40 lines of Express or Hono, and it starts faster, which matters where every cold start is paid for.

In an interview, avoid "Nest is better" and "Nest is bloated". Name the size of the team and the app, and what you would lose.

### interview
I choose Nest when the app is big enough to need structure: several developers, many modules, shared rules for auth, validation and errors, or the same logic behind HTTP and a queue. For one small endpoint or a serverless function, Express or Hono is simpler and starts faster. The price of Nest is more files, decorators and the container's start-up.

### task
For which of these is Nest the **weakest** choice?

### choices
1. A serverless function that receives one payment webhook, checks its signature and puts it on a queue
2. An API with 40 endpoints, three roles and five developers
3. A back end whose order logic is called from HTTP, a queue consumer and a nightly job
4. An existing Nest monolith from which one module becomes a separate service

### why
One endpoint, one job, no shared rules, and a cold start that counts: the container has nothing to organise. The other three are what modules and injection are for. In the last one the team even keeps its guards, pipes and tests.
