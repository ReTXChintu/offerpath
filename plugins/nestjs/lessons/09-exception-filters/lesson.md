---
id: exception-filters
title: Exception filters and one error shape
order: 9
minutes: 16
interviewWeight: 3
topics: [nestjs, nestjs exception filters, nestjs error handling]
---

## step error-shape
title: Every error in the same shape
kind: code
lang: typescript
check: script
minutes: 7

### concept
Whatever is thrown anywhere in the request ends in the exceptions layer. Nest's default filter answers an `HttpException` with its status, and anything else with a plain 500. Your own filter decides the shape:

```ts
@Catch()
export class LoggingFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    const response = host.switchToHttp().getResponse();
    const status = exception instanceof HttpException ? exception.getStatus() : 500;
    response.status(status).json({ oops: true });
  }
}
```

`@Catch()` with nothing in it catches **everything**, also things that aren't `Error`s. `@Catch(HttpException)` only that class and its subclasses. A filter gets an `ArgumentsHost`: the request and response, but not the handler.

An `HttpException` carries a body, from `getResponse()`: a string or an object. For a `ValidationPipe` error it is an object whose `message` is a **list** of problems.

Two rules for a production filter:

- an unknown error is a **500 with a neutral message**. Its real text can hold SQL, file paths or tokens, so it goes to the **log**, not to the client;
- log 5xx errors as errors. A 404 is not your failure.

Registered with `APP_FILTER`, the filter also shapes the 404 for a route that doesn't exist.

### interview
I register one global catch-all filter, so every error has the same shape: a code, a message, details for validation, and the path or request id. HttpExceptions keep their status, and anything unknown becomes a 500 with a neutral message while the real error goes to the log, because error texts can leak internals.

### task
Finish `ErrorFilter` and register it for the whole app. The answer is always

```json
{ "code": "NOT_FOUND", "message": "No such job", "details": [], "path": "/jobs/9" }
```

- `code`: the status's name (`HttpStatus[status]`); `path`: the request's `originalUrl`;
- `message`: the exception's message;
- when the exception's body holds a **list** of messages (validation): `message` is `Validation failed` and `details` the list;
- an unknown error: status 500, message `Internal server error`, nothing of the real error in the answer, and the real error logged with `this.logger.error`.

### hints
1. First separate two cases: an HttpException that knows its status, and anything else. Which of them may show its text to the client?
2. For an HttpException, read the body with getResponse and check whether its message is an array. For anything else, log the exception and use status 500 with the neutral message. Write status and body once at the end. Register the class with the APP_FILTER token.

### why
Four different sources (your 404, the validation pipe, an unknown route, a crash) gave one shape. The database password in the crash's text stayed in the log.

## step domain-errors
title: Services that don't know HTTP
kind: code
lang: typescript
check: script
minutes: 6

### concept
`throw new NotFoundException()` inside a service works, but it ties the business logic to HTTP. The same service may also run in a queue consumer or a cron job, where a 404 means nothing.

The alternative: the service throws **its own** errors, and a filter translates them at the edge:

```ts
export abstract class ShopError extends Error {}
export class OutOfStockError extends ShopError {}

@Catch(ShopError)
export class ShopErrorFilter implements ExceptionFilter {
  catch(error: ShopError, host: ArgumentsHost) { /* error class → status */ }
}
```

`@Catch(ShopError)` uses `instanceof`, so it gets every subclass, and nothing else: other errors go on to the next filter, or to Nest's default.

A filter may leave the writing to Nest: extend `BaseExceptionFilter` (from `@nestjs/core`) and call `super.catch(new ConflictException(…), host)`.

In a small app, HTTP exceptions in services are fine. Say that you know the trade-off.

### interview
My services throw domain errors, such as JobNotFoundError, that know nothing about HTTP. An exception filter with Catch on their base class maps each to a status. The same service then also works from a queue consumer or a cron job. In a small CRUD app I'd accept HttpExceptions in the service; it's a trade-off.

### task
`ApplicationsService` throws domain errors, and the client gets a 500 for all of them. Finish `DomainErrorFilter` and register it for the whole app, without changing the service:

- `JobNotFoundError` → 404, `AlreadyAppliedError` → 409;
- any other `DomainError` → 422;
- the body is `{ "message": <the error's message> }`;
- errors that aren't `DomainError`s are none of its business: they stay Nest's 500.

### hints
1. The filter catches nothing yet. Which one class do all of the service's errors share, and where does the decorator take it?
2. Give the Catch decorator the base class. In the method, choose the status with instanceof, falling back to 422, then set the status on the response and send the message as JSON. Register it with the APP_FILTER token.

### why
The service didn't change and still knows nothing about HTTP. The crash went past the filter, because `@Catch(DomainError)` never matched it.

## step which-filter
title: Which filter answers?
kind: predict
minutes: 3
answer: 1

### concept
Filters can be bound to a method, a controller or the app. Nest looks for the first one that **matches** the exception, starting closest to the route: method, then controller, then global. That one runs, and **only** that one.

So filters are not a chain like interceptors. If your method's filter has written an answer, the global one, with the logging in it, never sees the error. Three ways around that: do the logging in the narrow filter too, let the narrow filter extend a common base class, or keep one global filter that knows all the cases.

### interview
Nest picks one filter: the closest one whose Catch types match the exception, first the method's, then the controller's, then the global ones. The others don't run. So I don't put logging only in the global filter when some routes have filters of their own.

### task
The handler throws `new NotFoundException()`. Which filters run?

```ts
@Catch(BadRequestException)
class MethodFilter { /* writes an answer */ }

@Catch(HttpException)
class ControllerFilter { /* writes an answer */ }

@Catch()
class GlobalFilter { /* logs, writes an answer */ }

@Controller('jobs')
@UseFilters(ControllerFilter)
class JobsController {
  @Get(':id')
  @UseFilters(MethodFilter)
  findOne() {
    throw new NotFoundException();
  }
}
```

### choices
1. `MethodFilter`, because it is the closest to the handler
2. Only `ControllerFilter`
3. `ControllerFilter`, then `GlobalFilter`
4. Only `GlobalFilter`, because it catches everything

### why
`MethodFilter` is closer but only takes a `BadRequestException`. `NotFoundException` is an `HttpException`, so the controller's filter matches and answers. The search ends there: the global filter logs nothing.
