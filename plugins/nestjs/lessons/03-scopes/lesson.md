---
id: scopes
title: "Injection scopes: singleton, request, transient"
order: 3
minutes: 16
interviewWeight: 3
topics: [nestjs, nestjs injection scopes, nestjs request scope]
---

## step request-scope
title: One user's name on another user's answer
kind: code
lang: typescript
check: script
minutes: 6

### concept
A Nest provider is a **singleton** by default: one instance for the whole app, shared by every request. Node serves many requests at the same time, taking turns at each `await`. So a field that holds something about "the current request" is a bug waiting for traffic:

```ts
async report(user: string) {
  this.user = user;          // request A writes "asha"
  await this.load();         // request B runs now and writes "ravi"
  return `for ${this.user}`; // request A answers "for ravi"
}
```

Tests that send one request at a time never see it.

The **scope** says how long an instance lives:

| Scope | Instances |
|---|---|
| `Scope.DEFAULT` | one for the app |
| `Scope.REQUEST` | a new one for each request |
| `Scope.TRANSIENT` | a new one for each class that injects it |

```ts
@Injectable({ scope: Scope.REQUEST })
export class Basket {
  constructor(@Inject(REQUEST) private readonly request: Request) {}
}
```

`REQUEST` (from `@nestjs/core`) is the token of the current request object. Transient is for something like a logger that keeps the name of its owner.

The first question should still be: can I just **pass the value as an argument**? That needs no scope at all.

### interview
Providers are singletons by default, so I never keep per-request data in a field: two concurrent requests would overwrite each other at an await. I pass it as an argument, or make a small provider request-scoped so each request gets its own instance. Transient gives every consumer its own instance, for example a logger that knows its owner's name.

### task
Two people ask for `GET /report` at the same moment, and one gets the other's name. `CurrentUser` is a singleton, and `ReportController` writes the name into it.

Make `CurrentUser` belong to one request: it reads its own `name` from the request's `x-user` header. Then the controller has nothing to write, and it doesn't need the header any more. `Catalogue` must stay a single instance.

### hints
1. The shared object is CurrentUser. What if every request had its own, that fills in its name when it is made?
2. Give the Injectable decorator of CurrentUser the request scope, inject the request token into its constructor, and set the name from the header there. Then remove the line in the controller that writes the name.

### why
Each request now gets its own `CurrentUser`, so nothing can be overwritten. `Catalogue` was still built once: scope only spreads to the classes that **depend on** the request-scoped one. The next step looks at that.

## step scope-bubbles
title: What request scope costs
kind: predict
minutes: 4
answer: 3

### concept
A singleton can't hold a request-scoped instance: which request's would it be? So request scope **bubbles up**. Every class that injects a request-scoped provider becomes request-scoped too, and so does every class that injects *that* one, up to the controller.

```text
OrdersController  →  OrdersService  →  RequestLogger (REQUEST)
      ↑ request-scoped    ↑ request-scoped
```

It doesn't go down: what a request-scoped class *uses* keeps its own scope.

The price is paid on every request: Nest builds that whole branch again, runs the constructors, and leaves the objects for the garbage collector. A request-scoped logger injected everywhere quietly turns most of the app into per-request objects. Two more surprises:

- `onModuleInit` is not called on request-scoped instances;
- things without a request (a cron job, a queue consumer at startup) have no `REQUEST` to inject.

### interview
Request scope bubbles up the injection chain: anything that depends on a request-scoped provider, including the controller, is created again for each request. So one innocent request-scoped logger can make a large part of the app per-request, with the cost in allocation and latency. I keep request scope to a few leaves, or use AsyncLocalStorage instead.

### task
```ts
@Injectable({ scope: Scope.REQUEST })
class RequestLogger {}

@Injectable()
class PriceTable {}

@Injectable()
class OrdersService {
  constructor(private logger: RequestLogger, private prices: PriceTable) {}
}

@Controller('orders')
class OrdersController {
  constructor(private orders: OrdersService) {}
  @Get() list() { return []; }
}
```

The app starts and answers **three** requests to `GET /orders`. How many times did each constructor run?

### choices
1. `RequestLogger` 3, the other three classes 1
2. `RequestLogger` 1, `OrdersService` 3, `OrdersController` 3, `PriceTable` 1
3. All four classes 3
4. `RequestLogger` 3, `OrdersService` 3, `OrdersController` 3, `PriceTable` 1

### why
`OrdersService` depends on a request-scoped provider, so it becomes request-scoped, and so does the controller above it. `PriceTable` is only used by the branch and depends on nothing request-scoped, so it stays a singleton.

## step async-context
title: Per-request data without request scope
kind: code
lang: typescript
check: script
minutes: 6

### concept
Request ids are wanted everywhere: in logs, in calls to other services. Making that provider request-scoped would rebuild most of the app per request. Node has a tool for exactly this: **`AsyncLocalStorage`**. It keeps a value for everything that runs, however deep and however late, inside one callback:

```ts
const storage = new AsyncLocalStorage<{ tenant: string }>();

storage.run({ tenant: 'acme' }, () => next());

// anywhere below, also after an await:
storage.getStore()?.tenant; // 'acme'
```

In Nest it fits in two pieces:

- a **singleton** provider that owns the storage and offers a getter;
- a **middleware** that calls `run` around `next()`, so the rest of the request (guards, handler, services) runs inside.

Providers that read the context stay singletons. Outside a request `getStore()` is `undefined`, so decide what the getter answers then. (The `nestjs-cls` package is this idea, ready-made.)

### interview
For request ids and tenant data I prefer AsyncLocalStorage over request scope. A middleware runs the rest of the request inside storage.run, and a singleton context provider reads the store. Every service stays a singleton, and it works in deep calls after an await without passing the id through every method.

### task
`RequestContext` is request-scoped, so `InvoiceService` (slow to build) is built again for every request. Keep the behaviour (each answer carries its own `x-request-id`) with singletons only:

- `RequestContext` becomes a normal provider that owns an `AsyncLocalStorage`. `run(requestId, next)` runs `next` with that id, and `requestId` reads the current one, or `'none'` outside a request.
- `ContextMiddleware` calls `run` with the request's `x-request-id` header around `next`.

### hints
1. The middleware is already applied, but it only passes the request on. Everything after next should run inside the storage, so what has to wrap the call to next?
2. Remove the scope and the injected request from RequestContext, and give it a private storage of an object with the id. Its run method hands that object and the callback to the storage's own run. The getter reads the store with optional chaining and falls back to none. The middleware gets RequestContext injected.

### why
`InvoiceService` was built once, and the two overlapping requests still saw their own ids. The store follows the asynchronous call chain, not the instance.
