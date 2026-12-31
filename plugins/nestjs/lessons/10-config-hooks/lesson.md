---
id: config-hooks
title: Configuration, start and shutdown
order: 10
minutes: 14
interviewWeight: 2
topics: [nestjs, nestjs config, nestjs lifecycle hooks, nestjs graceful shutdown]
---

## step config
title: Refuse to start with a bad configuration
kind: code
lang: typescript
check: script
minutes: 7

### concept
`process.env` is a bag of optional strings. Read directly in services, a missing variable shows up as `undefined` in the middle of some request next week. `@nestjs/config` gives one place to load, check and inject it:

```ts
ConfigModule.forRoot({
  isGlobal: true,
  validate: (env) => ({ REGION: env.REGION ?? 'in', RETRIES: Number(env.RETRIES ?? 3) }),
});
```

`validate` gets the raw values and returns the configuration, with real types, or **throws**, and then the app doesn't start. Nest 12 also takes a schema (`validationSchema`, any Standard Schema library such as Zod, or Joi 18).

Read it through the injected service, never through `process.env`:

```ts
constructor(private readonly config: ConfigService<Config, true>) {}
this.config.get('RETRIES', { infer: true }); // a number
```

Report **all** problems at once. Fixing one variable per deploy is a bad afternoon.

### interview
I load configuration through the ConfigModule with a validate function or a schema, so a missing or malformed variable stops the app at startup with every problem in one message. Values are converted there, and services inject ConfigService instead of reading process.env, which also makes them easy to test.

### task
Write `validate(env)`:

- `DATABASE_URL`: required, starts with `postgres://`;
- `PORT`: optional, 3000 by default; a whole number from 1 to 65535, returned as a **number**;
- `MAIL_ENABLED`: optional, `true` or `false`, false by default; returned as a **boolean**;
- when something is wrong, throw **one** error that names **every** bad variable.

Then give `validate` to the `ConfigModule` in `AppModule`.

### hints
1. The raw values are texts, and the text "false" is truthy. What should each value become, and where do you collect the problems so that one doesn't hide the next?
2. Start with an empty list of problems. Check each variable and push a sentence with its name when it is wrong. At the end throw one error with all of them joined, or return the three converted values. Pass the function in the options of forRoot.

### why
The app with two bad variables refused to start and named both. `PORT` came out of `ConfigService` as a number, and `MAIL_ENABLED=false` as a real false.

## step hooks
title: Connect first, close last
kind: code
lang: typescript
check: script
minutes: 7

### concept
Nest calls these methods on your providers, controllers and modules when they exist, and **awaits** each one:

| When | Hook |
|---|---|
| start | `onModuleInit`, then `onApplicationBootstrap`, then the app listens |
| stop | `onModuleDestroy`, then `beforeApplicationShutdown`, then connections are closed, then `onApplicationShutdown` |

A constructor can't wait for anything, so connecting belongs in `onModuleInit` (or in an async factory).

Stopping has an order too, and it matters:

1. `onModuleDestroy`: stop **taking** work (pause a queue consumer, clear a timer).
2. Nest closes the HTTP server: no new connections, and the running requests may finish.
3. `onApplicationShutdown`: now nobody needs the database, so close it.

Close the database in `onModuleDestroy`, and the requests still running fail in every deploy.

`app.close()` runs the stop hooks. A deploy sends the process a `SIGTERM`, though, and Nest only listens to signals after **`app.enableShutdownHooks()`** in `main.ts`. It is off by default, and often forgotten.

### interview
I connect in onModuleInit, because Nest awaits it before the app listens. For shutdown I call enableShutdownHooks, so SIGTERM runs the hooks: in onModuleDestroy I stop taking new work, Nest then closes the HTTP server and lets the running requests finish, and only in onApplicationShutdown do I close the database.

### task
Fix `Database` and `configure`:

- it connects before the app answers its first request (`connect()` is async; the constructor can't wait);
- it closes only **after** the running requests have finished. Now a request that is running during a deploy fails;
- `configure(app)` makes Nest react to `SIGTERM`.

### hints
1. Look at when each of the two things happens now. Which start hook does Nest wait for, and which stop hook comes after the HTTP server has closed?
2. Move the connect call from the constructor into onModuleInit and return its promise. Rename the stop hook to the one that runs last. In configure, one call on the app turns the signals on.

### why
The request that was running when `close()` was called got its answer, because the database outlived the HTTP server. This is what "graceful shutdown" means in a Nest interview question.
