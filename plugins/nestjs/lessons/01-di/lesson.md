---
id: di
title: Modules, controllers, providers and injection
order: 1
minutes: 12
interviewWeight: 3
topics: [nestjs, nestjs dependency injection, nestjs providers, nestjs controllers]
---

## step first-module
title: Let Nest build your service
kind: code
lang: typescript
check: script
minutes: 6

### concept
In Express you import what you need and call it. In Nest you **declare** what a class needs, and Nest's **container** builds it and hands it over. Three kinds of class do the work:

| Class | Decorator | Job |
|---|---|---|
| controller | `@Controller('jobs')` | turns a request into a method call, and the return value into the answer |
| provider | `@Injectable()` | everything else: services, repositories, clients |
| module | `@Module({ … })` | lists which controllers and providers belong together |

```ts
@Injectable()
export class GreetingService {
  hello(name: string) {
    return `Hello, ${name}`;
  }
}

@Controller('greetings')
export class GreetingController {
  constructor(private readonly greetings: GreetingService) {}

  @Get(':name')
  hello(@Param('name') name: string) {
    return { text: this.greetings.hello(name) };
  }
}

@Module({ controllers: [GreetingController], providers: [GreetingService] })
export class GreetingModule {}
```

Nobody writes `new GreetingService()`. The constructor says "I need one", the module says "here is how to get one", and Nest connects the two when the app starts. By default it makes **one instance** and shares it.

The gain is not less typing. It is that the class no longer decides *which* service it gets, so a test, or another module, can give it a different one.

### interview
In Nest a class declares its dependencies in the constructor and the container supplies them. Controllers handle HTTP, providers hold the logic, and a module lists which ones belong together. Because the controller never creates its own service, I can replace that service in a test or swap the implementation without touching the controller.

### task
`JobsController` works, but it builds its own `JobsService` with `new`, so nobody can replace it. Make Nest inject the service:

- `JobsController` receives `JobsService` through its constructor;
- `JobsModule` knows the service.

`GET /jobs` and `GET /jobs/:id` keep answering as they do now.

### hints
1. The field creates the service itself. What does the controller have to do so that somebody else can hand the service in?
2. Declare the service as a private readonly constructor parameter. If Nest then says it can't resolve the controller's dependencies, read which list of the module is still empty.

### why
Nest read the constructor's parameter types, found `JobsService` in the module's providers and passed the shared instance in. The check then replaced that provider with a fake one without editing your controller. That was impossible with `new`.

## step metadata
title: What the container can and can't see
kind: predict
minutes: 4
answer: 2

### concept
How does Nest know that the first constructor parameter is a `JobsService`? TypeScript types are gone at runtime. The answer is `emitDecoratorMetadata` in `tsconfig.json`: for a class with a **decorator**, the compiler also writes down the constructor's parameter types, as values:

```ts
// constructor(private jobs: JobsService) becomes, roughly:
Reflect.metadata('design:paramtypes', [JobsService]);
```

Nest reads that list and uses each entry as the **token**: the key to look up in the container. `providers: [JobsService]` is short for `{ provide: JobsService, useClass: JobsService }`: the token is the class itself.

Three things follow:

- The class needs **some decorator**, or the compiler writes nothing. That is the practical job of `@Injectable()` on a service with dependencies.
- The type must **exist at runtime**. A class does. An `interface` or a `type` doesn't, so the compiler can only write `Object`.
- The compiler must support it. `tsc` and SWC can write this metadata; esbuild can't, so a tool built on esbuild needs an extra plugin for Nest.

### interview
Nest resolves constructor parameters from the metadata TypeScript emits with emitDecoratorMetadata, and uses the class as the lookup token. That's why a decorator is needed on the class, why an interface can't be injected by type because it doesn't exist at runtime, and why a plain esbuild build breaks Nest's injection.

### task
What happens when this app starts?

```ts
interface Mailer {
  send(to: string): void;
}

@Injectable()
class SmtpMailer implements Mailer {
  send(to: string) {}
}

@Injectable()
class SignupService {
  constructor(private readonly mailer: Mailer) {}
}

@Module({ providers: [SmtpMailer, SignupService] })
class AppModule {}
```

### choices
1. It works: `SmtpMailer` is the only class that implements `Mailer`, so Nest picks it
2. It starts, and `mailer` is `undefined` until the first call
3. It fails at startup: Nest can't resolve the dependencies of `SignupService`, because the parameter's type became `Object`
4. It doesn't compile: an interface can't be used as a constructor parameter type

### why
The interface is erased, so the metadata says `Object`, and no provider has the token `Object`. Nest never compares shapes the way TypeScript does. It fails when the app starts, not on the first request, which is the better moment to find out. The next lesson fixes it with a token of your own.
