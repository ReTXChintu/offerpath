# NestJS interview questions

Short model answers. Say them in your own words, and only claim experience you have.

## Dependency injection and modules

### 1. What does Nest add on top of Express?
Dependency injection, module boundaries, and a separate place for each cross-cutting concern: guards for access, pipes for input, interceptors around the handler, filters for errors. The HTTP server underneath is still Express by default, or Fastify, so Express middleware goes on working.

### 2. How does Nest know what to inject?
TypeScript's emitDecoratorMetadata writes the constructor's parameter types down for classes that have a decorator. Nest reads that list and uses each class as the token to look up in the module's container. That's why the class needs a decorator such as @Injectable, why an interface can't be injected by type, and why a compiler that doesn't emit the metadata, like plain esbuild, breaks injection.

### 3. How do you inject an interface?
It doesn't exist at runtime, so I give it a token of my own, usually a symbol, provide the implementation under it with useClass, and inject it with @Inject. An abstract class is the other way: it is a type and a runtime token at once.

### 4. useClass, useValue, useFactory, useExisting: when do you use each?
useClass to choose an implementation that Nest builds, useValue for config, constants and test fakes, useFactory when something needs set-up, with its dependencies in inject and async if it must connect first, and useExisting for a second token that gives the same instance. useClass with a class that is already provided makes a second instance.

### 5. Scenario: a provider can't be resolved in one module only, and works in the others. What do you check?
I read the error for the class, the argument index and the module. Then: does the owning module export the provider, does the failing module import the owning module, and is it asked for by the same token. If the argument has no name, the type wasn't there at runtime: an interface, a type-only import, or a circular import between the two files. I don't add the provider to the failing module's own list, because that makes a second instance.

### 6. Scenario: a service's cache is filled in one module and empty in another. Why?
There are probably two instances. The service is listed in the providers of both modules, instead of being exported from one and imported in the other. Each module then builds its own. The same happens with useClass for a second token where useExisting was meant.

### 7. What is a dynamic module, and what do forRoot and forFeature mean?
A static method that returns module metadata, so the module can take options. By convention forRoot is called once and sets up the shared, often global part, and forFeature is called in each feature module for its own piece, such as one repository, under a token made from its name. forRootAsync takes the options from injected providers.

### 8. How do you deal with a circular dependency?
forwardRef on both sides makes it work, because the class is then looked up after both files have loaded. But I read it as a design problem first: usually a shared part belongs in a third service, or one direction can become an event.

## Scopes

### 9. Which injection scopes are there, and what does request scope cost?
Singleton by default, request, and transient. Request scope spreads upwards: everything that injects a request-scoped provider, up to the controller, is created again for each request. That costs allocations and time, and one request-scoped logger can do it to most of the app. For request ids I prefer AsyncLocalStorage with a singleton that reads it.

### 10. Scenario: under load, some users see another user's name in the answer. Where do you look?
For request data kept in a field of a singleton. Two requests share the instance, and the second one overwrites the field while the first waits at an await. I pass the value as an argument, or use a request-scoped provider or AsyncLocalStorage. A cache whose key misses the user looks the same from outside, so I check that too.

## The request

### 11. In which order do middleware, guards, interceptors, pipes and filters run?
Middleware, guards, interceptors before the handler, pipes, the handler, interceptors after it in reverse order, and filters when something throws. Within each kind: global, controller, route. Filters start from the route, and only the first that matches runs.

### 12. Guard or middleware for authentication?
A guard. It knows which handler will run, so it can read decorators such as @Public or @Roles, it is injected like any provider, and it runs before pipes and the handler. Middleware doesn't know the handler. I use middleware for plain HTTP work: ids, CORS, raw bodies.

### 13. How does ValidationPipe work, and which options do you turn on?
It finds the DTO class from the parameter's metadata, builds an instance with class-transformer and checks it with class-validator. I turn on whitelist, so unknown properties never reach the service, forbidNonWhitelisted to refuse them, and transform to get real instances and types. Nested objects need ValidateNested and Type, or their rules don't run.

### 14. Scenario: validation decorators are in place, but bad input still gets through. What could be wrong?
No ValidationPipe is registered, or it is set up in main.ts and this is a test that never runs main.ts. The DTO is an interface or a type-only import, so there is no class to check. The nested DTO misses ValidateNested or Type. Or the handler takes the body as any, or reads it from the raw request.

### 15. How do you build role-based access?
A Roles decorator puts the allowed roles on the route, and one guard reads them with the Reflector, method first, then controller, and compares them with the user that the authentication guard put on the request. Wrong role is a 403, no user a 401. The authentication guard is global through APP_GUARD, with a Public decorator for open routes.

### 16. APP_GUARD or app.useGlobalGuards: what is the difference?
useGlobalGuards takes an instance you made yourself, outside the container, so nothing is injected, and it is missing in tests that build the app from the module. APP_GUARD is a provider: Nest creates it with its dependencies, and it comes with the module. The same goes for APP_PIPE, APP_INTERCEPTOR and APP_FILTER.

### 17. What do you use interceptors for?
Anything around the handler: timing and audit logs, one response envelope, caching, timeouts. The part after the handler goes in the RxJS pipe, with tap to look, map to change, catchError for errors. An interceptor can also skip the handler by returning a value with of.

### 18. How do you keep error responses consistent?
One global exception filter. HttpExceptions keep their status, domain errors are mapped to a status there, so the services know nothing about HTTP, and everything unknown is a 500 with a neutral message, with the real error in the log only.

## Running and testing

### 19. Scenario: with every deploy a few requests fail. What do you check in a Nest app?
Whether enableShutdownHooks is called, or SIGTERM ends the process without running any hook. Then the order: stop taking work in onModuleDestroy, let Nest close the server and finish the running requests, and close the database only in onApplicationShutdown. Outside the app: the readiness check, and that the platform waits long enough before it kills the process.

### 20. How do you test a Nest app?
Services as plain classes with a fake repository. Guards alone, with a hand-made ExecutionContext and a real Reflector. A few HTTP tests with Test.createTestingModule and supertest against the real module, where only the things that leave the process are overridden. Those cross guard, pipe and filter, and I choose them by risk.

### 21. How do you handle a transaction over two repositories?
The service opens the transaction and passes the transaction client to every repository call in the callback. The usual bug is a repository that uses its own injected client, so its write survives the rollback. Mails and events go out after the commit, or through an outbox table.

### 22. Event emitter, queue or microservice transport?
The event emitter is in memory, for side effects in the same app that may be lost. A queue such as BullMQ stores the job, retries it and survives a deploy, so its handler must be idempotent. Transports connect separate services: send with MessagePattern when I need the answer, emit with EventPattern when I don't.

### 23. Scenario: a call to client.send does nothing, and there is no error. Why?
send returns a cold observable: nothing goes out until somebody subscribes. I wrap it in firstValueFrom and await it, or use emit with an EventPattern handler if I don't need an answer.

### 24. When would you not choose Nest?
For something small with one job: a webhook receiver, a serverless function, a quick prototype. There the container, the decorators and the extra files give nothing back, and the start-up time counts. With several developers, many modules and shared rules, the fixed structure is worth it.
