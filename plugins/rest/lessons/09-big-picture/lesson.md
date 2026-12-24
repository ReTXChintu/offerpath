---
id: big-picture
title: Big picture
order: 9
minutes: 16
interviewWeight: 2
topics: [rest, express, http]
---

## step hateoas
title: HATEOAS (links in responses)
kind: read
minutes: 4

### concept
**HATEOAS** = *Hypermedia As The Engine Of Application State*. Long name, simple idea: **the response tells the client what it can do next, with links.** Like a web page: you don't type URLs, you click links.

### Without links

```json
{ "id": 42, "status": "pending", "total": 99.5 }
```

The client must *know* (from docs) that it can cancel with `POST /orders/42/cancel` and pay with `POST /orders/42/payments`.

### With links

```json
{
  "id": 42,
  "status": "pending",
  "total": 99.5,
  "_links": {
    "self":     { "href": "/orders/42" },
    "customer": { "href": "/customers/7" },
    "pay":      { "href": "/orders/42/payments", "method": "POST" },
    "cancel":   { "href": "/orders/42/cancel",   "method": "POST" }
  }
}
```

When the order is **paid**, the server simply leaves out `pay` and `cancel`. The client shows a "Pay" button only if the `pay` link exists. The business rule lives on the **server**, in one place.

### HAL and friends

**HAL** (Hypertext Application Language) is a common format: links go in `_links`, embedded related resources go in `_embedded`. Others: JSON:API (`links`), Siren, JSON-LD. Spring (Java) has HATEOAS support built in.

### Reality check

HATEOAS is the "highest level" of REST (Level 3 in the **Richardson Maturity Model**: Level 0 = one URL for everything, Level 1 = resources, Level 2 = HTTP methods + status codes, Level 3 = hypermedia links).

Most real APIs stop at **Level 2**. Why?
- Front-end and mobile developers usually code against **documentation** (OpenAPI) and generated clients, not by following links.
- It makes responses bigger and the server more work.

But **some** links are used everywhere, because they really help:
- **Pagination**: `"next": "/jobs?cursor=abc"`, `"prev"`, `"first"`, or the HTTP `Link` header (GitHub does this).
- **`Location` header** after `201 Created` or `202 Accepted`.
- A `self` link, or a `url` field, on each item.

```js
res.json({
  data: page,
  links: {
    self: `/jobs?limit=${limit}&offset=${offset}`,
    next: offset + limit < total ? `/jobs?limit=${limit}&offset=${offset + limit}` : null,
  },
});
```

### interview
HATEOAS means responses include links to related resources and to the actions that are allowed right now, so the client follows links instead of building URLs, and the server controls the workflow — for example a `cancel` link only while an order is pending. It's level 3 of the Richardson Maturity Model, and formats like HAL put links in `_links`. In practice most APIs are level 2 and use links only where they clearly help: pagination `next`/`prev` links, the Location header, and `self` URLs.

## step rest-vs-graphql-vs-grpc
title: REST vs GraphQL vs gRPC
kind: read
minutes: 4

### concept
Three popular ways to build an API. None is "best"; each fits different jobs.

### In one line each

- **REST** — many URLs (resources), HTTP methods, JSON. Simple, works everywhere, great HTTP caching.
- **GraphQL** — **one** URL (`POST /graphql`). The client sends a *query* that says exactly which fields it wants. A typed schema describes everything.
- **gRPC** — call functions on another server like local functions. Uses **Protocol Buffers** (protobuf: a compact binary format with a `.proto` schema) over **HTTP/2**. Very fast. Mostly server-to-server.

### Comparison

| | REST | GraphQL | gRPC |
|---|---|---|---|
| Endpoints | Many: `/users/1`, `/users/1/posts` | One: `/graphql` | Service methods: `UserService.GetUser` |
| Data format | JSON (text) | JSON (text) | Protobuf (binary, small, fast) |
| Transport | HTTP/1.1 or 2 | HTTP (usually POST) | HTTP/2 only |
| Schema / contract | Optional (OpenAPI) | Required (SDL, strongly typed) | Required (`.proto`) |
| Over-fetching (too much data) | Common: you get the whole user | No: ask only for the fields you need | Fixed messages |
| Under-fetching (too many calls) | Common: user, then posts, then comments | No: one query gets nested data | Design methods for it |
| HTTP caching (CDN, browser) | Easy: GET + Cache-Control + ETag | Hard: all POST to one URL; needs persisted queries or client cache (Apollo) | None built in |
| Errors | HTTP status codes | Usually 200 + `errors` array | gRPC status codes |
| Streaming | Not built in (SSE, WebSockets) | Subscriptions (often WebSockets) | Built in: server, client and two-way streaming |
| Browser support | Native | Native | Needs gRPC-Web + a proxy |
| Tooling | curl, Postman, Swagger | GraphiQL, Apollo, codegen | protoc codegen, grpcurl |
| Best for | Public APIs, CRUD, simple services | Many clients (web, mobile) with different data needs; BFF | Internal microservices, low latency, high volume |

*BFF = Backend For Frontend: an API layer made for one specific UI.*

### Errors: the big difference

**REST** puts the result in the **status code**: `404` if the author is missing, `400` if input is bad, `500` if the server broke. Every proxy, log and monitor understands it.

**GraphQL** usually answers **HTTP 200 even when something failed.** The HTTP request worked — the server got the query and ran it — so the problem is written **inside the body**, in an `errors` array:

```json
{
  "errors": [
    {
      "message": "Author not found",
      "locations": [{ "line": 1, "column": 10 }],
      "path": ["createPost"],
      "extensions": { "code": "NOT_FOUND" }
    }
  ],
  "data": null
}
```

- `message` — human text.
- `path` — which field failed (`createPost`).
- `extensions.code` — a machine-readable code that *you* choose (`NOT_FOUND`, `UNAUTHENTICATED`, `BAD_USER_INPUT`). Clients should check this, not the HTTP status.
- `data: null` — nothing came back, because the failed field was the top-level one and it is non-nullable.

So with GraphQL: **status 200 does not mean success. Always check `errors`.**

#### Partial failure (partial success)

A GraphQL query can ask for many fields at once. Each field has its own resolver (a function that loads it). If **one** resolver fails, the others still return data:

```graphql
query { me { name } recommendations { title } }
```

```json
{
  "data": {
    "me": { "name": "Asha" },
    "recommendations": null
  },
  "errors": [
    { "message": "Recommendation service timed out", "path": ["recommendations"],
      "extensions": { "code": "SERVICE_UNAVAILABLE" } }
  ]
}
```

`me` worked, `recommendations` failed → it is `null`, and the error says *where* (`path`). The page can still show the user's name and hide the recommendations box. REST can't say "half OK" in one status code — you would make two calls, or use `207 Multi-Status` (rare).

Rule: a failed field becomes `null`. If that field is **non-nullable** (`String!`), the `null` "bubbles up" to the nearest nullable parent — maybe all the way to `data: null`.

#### When GraphQL DOES return a non-200 status

The **GraphQL-over-HTTP** spec says: with the newer response type `application/graphql-response+json`, the status reflects whether the query could even **run**:

- **400 Bad Request** — the body is not valid JSON, the query has a syntax error (cannot parse), or it fails validation (asks for a field that doesn't exist). Nothing was executed, so `data` is absent.
- **401 / 403** — rejected **before** GraphQL runs, e.g. an API gateway or auth middleware with no valid token. (Auth errors *inside* a resolver are usually 200 + `UNAUTHENTICATED` code.)
- **405** — e.g. a mutation sent with GET.
- **429** — rate limit at the gateway.
- **5xx** — the server is down, crashed before executing, or a proxy failed (502/503/504).

With the older `application/json` type, many servers return 200 even for validation errors. Once execution **starts**, the answer is **200**, with errors in the body.

### gRPC errors

gRPC has its own **status codes** (not HTTP codes), sent in trailers:
`OK`, `INVALID_ARGUMENT` (like 400), `UNAUTHENTICATED` (401), `PERMISSION_DENIED` (403), `NOT_FOUND` (404), `ALREADY_EXISTS` (409), `FAILED_PRECONDITION`, `RESOURCE_EXHAUSTED` (429), `UNAVAILABLE` (503, safe to retry), `DEADLINE_EXCEEDED` (timeout), `INTERNAL` (500).

A tiny `.proto`:

```proto
service UserService {
  rpc GetUser (GetUserRequest) returns (User);
  rpc WatchUsers (Empty) returns (stream User); // server streaming
}
message GetUserRequest { int32 id = 1; }
message User { int32 id = 1; string name = 2; }
```

### Which to choose?

- Public API, simple CRUD, need caching → **REST**.
- Many different UIs needing different shapes of nested data → **GraphQL** (often as a gateway in front of REST/gRPC services).
- Internal service-to-service, high traffic, streaming → **gRPC**.
- They mix well: gRPC inside, REST or GraphQL at the edge.

### interview
REST is resource-based with many URLs, uses HTTP status codes and gets easy HTTP caching. GraphQL has one endpoint and a typed schema; the client asks for exactly the fields it needs, which fixes over- and under-fetching, but caching is harder, and it usually returns HTTP 200 with an `errors` array — even partial results, where failed fields are null and the error has a `path` — so clients must check `errors` and `extensions.code`. It returns 4xx only when the request can't execute at all, like a parse or validation error, or auth at the gateway. gRPC uses protobuf over HTTP/2 with its own status codes and streaming, and is best for fast internal service-to-service calls.

## step nestjs-equivalents
title: NestJS equivalents
kind: read
minutes: 4

### concept
You already know NestJS. NestJS runs **on top of Express** (or Fastify). Everything you wrote by hand in this playground has a NestJS "place". Use this page to translate quickly in the interview.

### The map

| Express (what you wrote here) | NestJS |
|---|---|
| `app.get('/jobs/:id', handler)` | `@Controller('jobs')` + `@Get(':id')` method |
| `req.params`, `req.query`, `req.body`, `req.get()` | `@Param()`, `@Query()`, `@Body()`, `@Headers()` |
| `res.status(201)`, `res.set(...)` | `@HttpCode(201)`, `@Header('Cache-Control', '...')` (POST is 201 by default) |
| zod schema + `safeParse` → 400 | DTO class + **class-validator** + `ValidationPipe` |
| `Number(req.params.id)` | `ParseIntPipe` (gives 400 if not a number) |
| Service object (routes → controller → service) | `@Injectable()` provider, injected by **DI** (dependency injection) |
| `express.Router()` per feature | `@Module({ controllers, providers })` |
| Auth middleware → 401 / role check → 403 | **Guards** (`CanActivate`), `@UseGuards(AuthGuard, RolesGuard)` |
| Logging / timing middleware, response mapping, caching | **Interceptors** (`NestInterceptor`, runs before AND after the handler) |
| Error middleware `(err, req, res, next)` | **Exception filters** (`@Catch()`), `throw new NotFoundException()` |
| `/v1`, `/v2` routers | `app.enableVersioning({ type: VersioningType.URI })` + `@Version('2')` |
| CORS middleware | `app.enableCors({ origin: [...] })` |
| Rate limit middleware | `@nestjs/throttler` (`ThrottlerGuard`) |
| multer | `@UseInterceptors(FileInterceptor('avatar'))` + `@UploadedFile()` |
| Hand-written OpenAPI | `@nestjs/swagger` (`@ApiProperty`, `SwaggerModule.setup`) |

### Controller + DTO

```ts
import { IsString, IsEnum, IsOptional, IsBoolean, MinLength } from 'class-validator';

export class CreateJobDto {
  @IsString() @MinLength(3) title: string;
  @IsString() company: string;
  @IsOptional() @IsBoolean() remote?: boolean;
  @IsEnum(['open', 'closed']) status: 'open' | 'closed';
}

@Controller('jobs')
export class JobsController {
  constructor(private readonly jobs: JobsService) {}   // DI

  @Get(':id')
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.jobs.findOne(id);                       // returned value -> JSON, 200
  }

  @Post()                                               // 201 by default
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('recruiter')
  create(@Body() dto: CreateJobDto) {
    return this.jobs.create(dto);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.jobs.remove(id);
  }
}
```

### Global validation pipe

```ts
app.useGlobalPipes(new ValidationPipe({
  whitelist: true,              // remove fields that are not in the DTO
  forbidNonWhitelisted: true,   // ...or answer 400 if unknown fields are sent
  transform: true,              // turn plain JSON into the DTO class, "5" -> 5 for typed params
}));
```

Invalid body → automatic **400** with a list of messages.

### Guard (auth + roles)

```ts
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private reflector: Reflector) {}
  canActivate(ctx: ExecutionContext): boolean {
    const roles = this.reflector.get<string[]>('roles', ctx.getHandler());
    if (!roles) return true;
    const user = ctx.switchToHttp().getRequest().user;   // set by the JWT guard
    return roles.includes(user?.role);                   // false -> 403 Forbidden
  }
}
```

A guard returning `false` gives **403**. The JWT guard (e.g. Passport `AuthGuard('jwt')`) throws `UnauthorizedException` → **401**.

### Interceptor (logging / response mapping)

```ts
@Injectable()
export class TimingInterceptor implements NestInterceptor {
  intercept(ctx: ExecutionContext, next: CallHandler) {
    const start = Date.now();
    return next.handle().pipe(
      map((data) => ({ data })),                                         // wrap every response
      tap(() => console.log(`${Date.now() - start} ms`)),
    );
  }
}
```

### Exception filter (problem+json)

```ts
@Catch(HttpException)
export class ProblemFilter implements ExceptionFilter {
  catch(exception: HttpException, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse();
    const status = exception.getStatus();
    res.status(status).type('application/problem+json').json({
      type: 'about:blank', title: exception.message, status,
    });
  }
}
```

### Request lifecycle order (asked often!)

**Middleware → Guards → Interceptors (before) → Pipes → Controller handler → Interceptors (after) → Exception filters** (if something throws).

### interview
NestJS is a structured layer on top of Express or Fastify. Routes become controller methods with decorators like `@Get` and `@Body`; validation is a DTO with class-validator plus a global ValidationPipe with whitelist and transform; services are injectable providers wired by dependency injection inside modules. Auth and roles are guards (401/403), cross-cutting logic like logging or response mapping is interceptors, and error formatting is exception filters. The order is middleware, guards, interceptors, pipes, handler, then interceptors on the way out, with filters catching exceptions.

## step openapi
title: OpenAPI / Swagger
kind: read
minutes: 4

### concept
**OpenAPI** is a standard file format (YAML or JSON) that **describes your REST API**: every path, method, parameter, request body, response, status code and auth type. **Swagger** is the old name of the spec, and today the name of the tools around it (Swagger UI, Swagger Editor).

It is a **contract** between backend and frontend: both sides agree on it, then both build.

### A small example

```yaml
openapi: 3.1.0
info:
  title: Jobs API
  version: 1.0.0
paths:
  /jobs/{id}:
    get:
      summary: Get one job
      parameters:
        - name: id
          in: path
          required: true
          schema: { type: integer }
      responses:
        '200':
          description: The job
          content:
            application/json:
              schema: { $ref: '#/components/schemas/Job' }
        '404':
          description: Job not found
components:
  schemas:
    Job:
      type: object
      required: [id, title, company]
      properties:
        id: { type: integer }
        title: { type: string, minLength: 3 }
        company: { type: string }
        status: { type: string, enum: [open, closed] }
  securitySchemes:
    bearerAuth: { type: http, scheme: bearer, bearerFormat: JWT }
```

### What you get from one file

- **Swagger UI** — a web page with "Try it out" buttons (`swagger-ui-express` in Express, `SwaggerModule.setup('docs', app, doc)` in NestJS).
- **Generated clients** — TypeScript, Kotlin, Swift SDKs with `openapi-generator` or `openapi-typescript`. The front end gets typed functions, no hand-written fetch code.
- **Mock servers** — front end can start before the backend is done (Prism, Stoplight).
- **Request validation** — middleware like `express-openapi-validator` rejects requests that don't match (400).
- **Contract testing** — tests check the real responses match the spec (e.g. Schemathesis, Dredd, Pact for consumer-driven contracts), so the docs never lie.
- **Postman / Insomnia** can import it.

### Design-first vs code-first

| | Design-first | Code-first |
|---|---|---|
| How | Write the YAML first, review it, then code | Write code with annotations/decorators; the spec is generated |
| Tools | Swagger Editor, Stoplight | `@nestjs/swagger`, zod-to-openapi, tsoa, swagger-jsdoc |
| Good | Teams agree early; front and back work in parallel; good API reviews | Spec never gets out of date with code; less duplicate work |
| Bad | Spec and code can drift (need contract tests) | API design gets less thought; leaks code details |

Many teams use code-first for internal APIs and design-first for public APIs.

### Tips

- Describe **error** responses too (400, 401, 404, 409, 422), with one shared error schema (e.g. problem+json).
- Use `$ref` to reuse schemas.
- Use `examples` — they make the docs much more useful.
- Version the spec file in git and review changes like code; a removed field is a breaking change.

### interview
OpenAPI is a machine-readable contract for a REST API — paths, parameters, request and response schemas, status codes and security — in YAML or JSON; Swagger is the tooling around it, like Swagger UI. From one spec we get interactive docs, generated typed clients, mock servers and request validation. I've used code-first with `@nestjs/swagger` decorators so the spec stays in sync with the code; for public APIs design-first is better so teams agree before coding, and contract tests make sure the implementation matches the spec.
