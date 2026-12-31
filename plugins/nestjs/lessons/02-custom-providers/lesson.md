---
id: custom-providers
title: Custom providers and tokens
order: 2
minutes: 13
interviewWeight: 3
topics: [nestjs, nestjs custom providers, nestjs injection tokens]
---

## step interface-token
title: Inject an interface with a token
kind: code
lang: typescript
check: script
minutes: 6

### concept
A provider is really a pair: a **token** (the key) and a **recipe** (how to make the value). With `providers: [JobsService]` the class is both. When the type doesn't exist at runtime, you choose the token yourself, usually a `Symbol`:

```ts
export const CLOCK = Symbol('CLOCK');

@Module({
  providers: [{ provide: CLOCK, useClass: SystemClock }],
})
```

and ask for it by name with `@Inject`:

```ts
constructor(@Inject(CLOCK) private readonly clock: Clock) {}
```

Now `Clock` can be an interface: `@Inject(CLOCK)` tells **Nest** what to look up, and `Clock` tells **TypeScript** what you may call on it. Nothing checks that the two agree, so keep the token beside the interface.

The recipes:

| Recipe | Gives | Used for |
|---|---|---|
| `useClass` | an instance Nest builds, with its own dependencies injected | choosing an implementation |
| `useValue` | exactly this value | config, constants, a fake in a test |
| `useFactory` | what the function returns (it may take injected arguments) | a client that needs setting up |
| `useExisting` | the **same** instance another token has | a second name for a provider |

An abstract class is a good alternative to a symbol: it exists at runtime, so it can be the type and the token at once.

### interview
Interfaces don't exist at runtime, so I bind them with a custom token: provide a symbol with useClass, and inject it with @Inject. The service then depends on the interface, and the module decides which implementation it gets. An abstract class works too, because it can be both the type and the token.

### task
`ApplicationsService` should depend on the `Notifier` interface, not on a concrete class. Nest can't start the app now: it doesn't know what a `Notifier` is.

- Provide `EmailNotifier` under the token `NOTIFIER`.
- Inject that token into `ApplicationsService`.

### hints
1. The parameter's type is an interface, so at runtime there is nothing to look up. The token at the top of the file is what Nest should look for: who has to mention it?
2. Two places need the token: the module's providers, as an object with provide and useClass, and the constructor parameter, with the Inject decorator. Keep the interface as the parameter's type.

### why
The service names only the interface and the token. The check started the same module with another notifier under `NOTIFIER`, and `ApplicationsService` used it without a change. In an interview this is "depend on an abstraction" in Nest's own terms.

## step factories
title: Values, factories and a slow start
kind: code
lang: typescript
check: script
minutes: 7

### concept
Some things can't be built by calling a constructor: a database client that must connect first, or a limiter whose size comes from the configuration. `useFactory` is a function that returns the value; `inject` lists the **tokens** Nest passes as its arguments, in the same order:

```ts
{
  provide: 'CACHE',
  inject: [SETTINGS],
  useFactory: async (settings: Settings) => {
    const client = createClient(settings.cacheUrl);
    await client.connect();
    return client;
  },
}
```

The factory may be `async`. Nest **awaits** it before it builds anything that depends on it, and the app doesn't listen until every one has finished. So:

- whoever injects `'CACHE'` gets the connected client, never a promise;
- when the factory rejects, the app doesn't start. For something the app can't live without, that is what you want: a deploy that fails at once is easier to handle than one that fails on each request.

### interview
For anything that needs set-up I use an async useFactory provider, with its dependencies listed in inject. Nest awaits it before it creates the dependents and before the app listens, so nobody ever sees a half-connected client. And if the connection fails, the app fails to start, which the deployment notices.

### task
`SearchService` needs a connected `SearchClient`. Complete the module's providers:

- `SETTINGS`: the plain value `settings`;
- `SearchClient`: made by a factory that receives `SETTINGS`, creates the client with `settings.searchUrl`, **waits** for `connect()`, and returns the client.

`GET /search` must work on the first request, and an app whose client can't connect must not start.

### hints
1. SearchClient can't be listed as a plain class: Nest would try to inject a string into its constructor, and nobody would call connect.
2. Use a value recipe for the settings. For the client use a factory: its inject list names the settings token, and the function must be async so it can wait for connect before it returns the client.

### why
Nest waited for the factory, so `SearchService` got a client that was already connected. When the check gave an address that refuses the connection, the app failed at start instead of answering errors later.
