---
id: request-lifecycle
title: "The request lifecycle: who runs when"
order: 5
minutes: 12
interviewWeight: 3
topics: [nestjs, nestjs request lifecycle, nestjs middleware]
---

## step order
title: Predict the order
kind: predict
minutes: 5
answer: 1

### concept
Between the socket and your method, Nest runs a fixed sequence:

```text
middleware
  → guards
    → interceptors (before)
      → pipes
        → the handler
      → interceptors (after)
exception filters, when something throws
```

What each one is for:

| Piece | Question it answers | Can it stop the request? |
|---|---|---|
| middleware | plain Express work: ids, CORS, raw bodies | yes, by answering itself |
| guard | may this request go on? | yes: returning false gives a 403 |
| interceptor | wrap the handler: time it, change the answer, cache it | yes, by not calling the handler |
| pipe | turn and check one argument | yes: it throws, usually a 400 |
| filter | an error happened: what do we answer? | it writes the answer |

Within one kind the order is **global → controller → route**. On the way **out** interceptors run in reverse, like the layers of an onion: the first in is the last out. Filters go the other way too: the one closest to the route gets the error first.

Two results of this order come up in interviews:

- guards run **before** pipes, so a guard sees the raw, unvalidated body;
- middleware runs before Nest knows the handler, so it can't read a handler's decorators.

### interview
Middleware, then guards, then interceptors on the way in, then pipes, then the handler, then interceptors on the way out in reverse, and exception filters if anything throws. Within each kind it is global, controller, route. So authentication belongs in a guard, validation in a pipe, and a guard can't rely on a validated body.

### task
A global interceptor `G`, a route interceptor `R`, a guard, a pipe and the handler each write one word when they run. The interceptors write before the handler (`G in`, `R in`) and after it (`G out`, `R out`). What does one successful request write?

### choices
1. `G in, R in, guard, pipe, handler, R out, G out`
2. `guard, G in, R in, pipe, handler, R out, G out`
3. `guard, pipe, G in, R in, handler, G out, R out`
4. `guard, G in, R in, pipe, handler, G out, R out`

### why
Guards decide before any interceptor starts, so a refused request is never timed or cached by one. Pipes run **inside** the interceptors, just before the handler, which means an interceptor also sees a validation error pass by. On the way out the inner interceptor finishes first.

## step right-place
title: Put the audit line where it can work
kind: code
lang: typescript
check: script
minutes: 7

### concept
Many Nest bugs are the right code in the wrong piece. Ask what the code **needs to know**:

- needs the signed-in user? It must run after the guard that finds the user.
- needs the controller and method? Middleware can't know them; guards and interceptors get them from an `ExecutionContext`.
- needs the result, or the time it took? Only an interceptor runs on both sides of the handler.

An interceptor's shape:

```ts
@Injectable()
export class SizeInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler) {
    const method = context.getHandler().name; // 'findAll'
    return next.handle().pipe(tap((body) => console.log(method, body.length)));
  }
}
```

`next.handle()` runs the rest (pipes and handler) and gives its result as an RxJS `Observable`. `tap` looks at the value as it passes and changes nothing. `context.getClass()` is the controller class, and `context.switchToHttp().getRequest()` the request.

### interview
I choose the piece by what it needs to know. Middleware runs before routing, so it knows neither the user nor the handler. An interceptor runs after the guards and around the handler, so it has the user, the controller and method from the execution context, the result and the duration. That makes it the place for audit logs and metrics.

### task
The audit log should say who called what, but each line says `undefined`, because it is written in a middleware, before the guard has found the user. Refused requests are written too, and they shouldn't be.

Finish `AuditInterceptor` and use it instead of `AuditMiddleware`. After a **successful** request it adds one line to `AuditLog`, such as `asha JobsController.findAll`. Bind it to `JobsController` with `@UseInterceptors`.

### hints
1. Check the order: the guard writes the user on the request, and the middleware has already run by then. Which piece runs after the guard and also knows the handler?
2. In the interceptor, take the request from the context, return next.handle piped through tap, and write the line inside tap, so only a finished handler is recorded. The class name comes from getClass and the method name from getHandler. Then remove the middleware from the module and put the UseInterceptors decorator on the controller.

### why
The interceptor ran after the guard, so the user was known, and a refused request never reached it. The line is written in `tap`, after the handler, so a handler that throws isn't recorded as a success.
