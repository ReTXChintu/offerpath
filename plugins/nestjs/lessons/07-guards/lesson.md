---
id: guards
title: "Guards: who are you, and may you"
order: 7
minutes: 19
interviewWeight: 3
topics: [nestjs, nestjs guards, nestjs authentication, nestjs roles guard]
---

## step auth-guard
title: A bearer token guard
kind: code
lang: typescript
check: script
minutes: 7

### concept
A guard answers one question: may this request go on? It has one method, and it gets the `ExecutionContext`:

```ts
@Injectable()
export class KioskGuard implements CanActivate {
  constructor(private readonly kiosks: KioskService) {}

  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest();
    request.kiosk = await this.kiosks.find(request.headers['x-kiosk']);
    return Boolean(request.kiosk);
  }
}
```

- `true`: the request goes on.
- `false`: Nest answers **403** Forbidden.
- throw: your exception decides. An authentication guard should throw `UnauthorizedException` (**401**).

401 means "I don't know who you are", 403 means "I know, and you may not". Returning `false` for a missing token gives the wrong one, and clients that refresh their token on a 401 won't.

What a guard finds, it leaves on the request (`request.user`), and a small **parameter decorator** hands it to the handler:

```ts
export const CurrentKiosk = createParamDecorator(
  (data: unknown, context: ExecutionContext) => context.switchToHttp().getRequest().kiosk,
);
```

This is what `@nestjs/passport` and `@nestjs/jwt` do for you; the lesson has a small token service instead, so you see the whole path.

### interview
Authentication goes in a guard: it reads the bearer token, verifies it, puts the user on the request, and throws UnauthorizedException when the token is missing, invalid or expired. I throw instead of returning false, because false means 403, and the client needs a 401 to know that it must log in or refresh. Handlers read the user through a small parameter decorator.

### task
Write `AuthGuard` with the given `TokenService`:

- read `Authorization: Bearer <token>`;
- `tokens.verify(token)` returns the user, or **throws** for a bad or expired token;
- put the user on `request.user`; answer **401** for a missing header, another scheme or a bad token.

Then finish the `CurrentUser` decorator, so `GET /me` answers the user.

### hints
1. The guard lets everybody in. Which status should a request without a valid token get, and does returning false give that status?
2. Take the header, split it into the scheme and the token, and throw an UnauthorizedException when the scheme isn't Bearer or the token is missing. Wrap verify in a try and catch, and throw the same exception in the catch. The decorator's function returns the user from the request in the context.

### why
Every kind of bad token ended in the same 401, and the error from `verify` never reached the client as a 500. The handler only sees a user that was checked.

## step roles
title: "@Roles with the Reflector"
kind: code
lang: typescript
check: script
minutes: 6

### concept
Which roles may call a route is **data about the route**. A decorator writes it down, and one guard reads it for all routes:

```ts
export const Features = Reflector.createDecorator<string[]>();

@Features(['beta'])
@Get('new-search')
search() {}
```

The guard asks the `Reflector` (a provider Nest always has):

```ts
const features = this.reflector.getAllAndOverride(Features, [
  context.getHandler(), // the method first
  context.getClass(),   // then the controller
]);
```

`getAllAndOverride` takes the **first** place that has a value, so a method's decorator replaces the controller's. `getAllAndMerge` would join the two. `undefined` means nobody decorated it; decide what that means. Usually: any signed-in user may call it.

Older code writes the same with `SetMetadata('roles', roles)` and `reflector.get('roles', …)`: the same thing with a string key.

The roles guard needs `request.user`, so it must run **after** the authentication guard: `@UseGuards(AuthGuard, RolesGuard)` runs them in that order.

### interview
I put the required roles on the route with a decorator, and one guard reads them with the Reflector, method first, then controller, using getAllAndOverride. If the route has no roles, the guard allows it. It returns false for the wrong role, which gives a 403, and it has to run after the authentication guard, because it needs the user on the request.

### task
Finish `RolesGuard`:

- a route's `@Roles` replaces its controller's `@Roles`;
- a user with **one of** the listed roles may pass, others get 403;
- without any `@Roles`, everybody who is signed in may pass.

`AuthGuard` is given: it reads the user from the `x-user` and `x-role` headers.

### hints
1. The guard doesn't look at the decorator yet. Where are the roles written, and in which two places can they be?
2. Ask the reflector for the Roles decorator with the override method, giving it the handler and then the class. If that is undefined, return true. Otherwise check that the list includes the role of the user on the request.

### why
`GET /jobs/stats` opened the route to recruiters although the controller says admin, because the method's own decorator came first. The guard contains no route names, so a new route needs only a decorator.

## step global-guard
title: Closed by default, with @Public
kind: code
lang: typescript
check: script
minutes: 6

### concept
With `@UseGuards(AuthGuard)` on each controller, the day somebody forgets it, a route is open and nothing complains. The safer way round: guard **everything**, and mark the few open routes.

There are two ways to register something globally:

| Way | Dependency injection |
|---|---|
| `app.useGlobalGuards(new AuthGuard(…))` in `main.ts` | no: you build it, outside every module |
| `{ provide: APP_GUARD, useClass: AuthGuard }` in a module | yes: Nest builds it and injects what it needs |

`APP_GUARD`, `APP_PIPE`, `APP_INTERCEPTOR` and `APP_FILTER` come from `@nestjs/core`. The module where you write it only decides which providers can be injected; the guard itself is still global. Several `APP_GUARD` entries run in the order they are listed.

There is a testing reason too: what `main.ts` sets up isn't there when a test builds the app from `AppModule`. An `APP_GUARD` is part of the module, so tests run with it.

### interview
I register the authentication guard globally with the APP_GUARD token, so routes are closed by default and only a Public decorator opens them. APP_GUARD instead of useGlobalGuards, because then Nest creates the guard and can inject its dependencies, and tests that build the app module get it too.

### task
Only `GET /jobs` is protected; somebody forgot `GET /reports`. Close the app by default:

- register `AuthGuard` for the whole app, in `AppModule`, so its `TokenService` is injected;
- a route or a controller marked `@Public()` stays open: `GET /health` needs no token.

Then the `@UseGuards` on `JobsController` isn't needed any more.

### hints
1. Which token makes a provider a guard for every route? And how does the guard find out that a route is marked?
2. Add an object to the module's providers that provides APP_GUARD with the guard class. In the guard, ask the injected reflector for Public on the handler and the class before it looks at the token, and return true when it is set. Put the Public decorator on the health route.

### why
`GET /reports` was closed without touching its controller. A forgotten decorator now leads to a 401 that somebody reports the same day, not to an open route that nobody notices.
