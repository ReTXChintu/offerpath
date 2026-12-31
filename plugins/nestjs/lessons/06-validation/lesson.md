---
id: validation
title: DTOs, ValidationPipe and custom pipes
order: 6
minutes: 18
interviewWeight: 3
topics: [nestjs, nestjs validation, class-validator, class-transformer, nestjs pipes, nestjs dto]
---

## step dto
title: Refuse what you didn't ask for
kind: code
lang: typescript
check: script
minutes: 7

### concept
A TypeScript type doesn't check a request: at runtime the body is whatever the client sent. In Nest the usual answer is a **DTO class** with `class-validator` decorators, plus the built-in `ValidationPipe`:

```ts
export class CreateUserDto {
  @IsEmail()
  email!: string;

  @IsInt()
  @Min(18)
  @IsOptional()
  age?: number;
}

app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
```

It must be a **class**: the pipe finds the rules through the parameter's metadata, and an interface leaves none (nor does a class imported with `import type`). Then the pipe has nothing to check, and lets everything through without a word.

The options that matter:

| Option | Effect |
|---|---|
| `whitelist` | removes properties that have no decorator |
| `forbidNonWhitelisted` | answers 400 for them instead (needs `whitelist`) |
| `transform` | hands you a real instance of the DTO, with basic types converted |

Without `whitelist`, `{ "title": "…", "isAdmin": true }` goes straight into a `save(dto)`. That is the **mass assignment** hole, and the best reason to name this option in an interview.

Nest 12 also takes Zod and other Standard Schema libraries with `StandardSchemaValidationPipe`. The class way is still fully supported, and it is what most code bases have.

### interview
I describe the body with a DTO class and class-validator decorators, and turn on a global ValidationPipe with whitelist, forbidNonWhitelisted and transform. Whitelist matters for security: without it extra fields like isAdmin reach the service. The DTO has to be a class, because an interface doesn't exist at runtime and would silently validate nothing.

### task
Protect `POST /jobs`:

- `title`: a string of at least 3 characters;
- `level`: one of `junior`, `mid`, `senior`;
- `salary`: optional; when given, a whole number, 0 or more.

In `configure(app)` (the part of `main.ts` the checks call) turn on validation so that an unknown property is **refused** with a 400.

### hints
1. The DTO has no rules, and nothing in configure reads them. You need both: decorators on the class, and a global pipe.
2. Use the string, minimum length, is-in, integer, minimum and optional decorators from class-validator. For the pipe, the option that refuses unknown properties only works together with whitelist.

### why
The pipe read the rules from the class, refused each bad body with a 400 that lists every problem, and refused `isAdmin` instead of saving it. The handler never ran for any of them.

## step query-dto
title: Query strings are strings
kind: code
lang: typescript
check: script
minutes: 6

### concept
Everything in a URL is text: `?page=2` arrives as `'2'`. `@IsInt()` refuses it, and `'2' * 20` works by accident while `'2' + 1` gives `'21'`.

A DTO can also **convert**, with `transform: true` and `class-transformer`:

```ts
export class RangeDto {
  @Type(() => Number)
  @IsInt()
  from: number = 0;
}
```

The pipe first builds an instance of the class (`@Type` turns the text into a number, and the field's own default stays when the key is missing) and only then runs the validators. `?from=abc` becomes `NaN`, and `@IsInt()` refuses that.

There is a global switch, `enableImplicitConversion`, that converts by the declared type without `@Type`. Be careful with it: any non-empty string converts to `true`, so `?remote=false` becomes `true`.

For one simple value, the built-in pipes are enough: `@Param('id', ParseIntPipe) id: number`.

### interview
Query parameters always arrive as strings, so I use a query DTO with transform on and an explicit Type decorator for numbers, with defaults and a maximum page size on the class. I avoid implicit conversion, because the string "false" becomes true. For a single parameter I use ParseIntPipe.

### task
Finish `ListJobsDto` for `GET /jobs?page=&limit=`:

- `page`: a whole number from 1; 1 when missing;
- `limit`: a whole number from 1 to 50; 20 when missing.

The handler answers `{ page, limit, skip }`, and they must be real numbers. `configure` is done, except that its pipe doesn't convert yet.

### hints
1. The handler gets a plain object with text in it. Two things are missing: the option that makes the pipe convert, and the class saying what to convert to.
2. Turn on transform in the pipe. On both fields put the Type decorator with Number, then the integer, minimum and maximum rules, and give each field a default value in the class.

### why
The conversion happened before the validation, so `'2'` became `2` and `abc` was refused as not an integer. The maximum on `limit` isn't cosmetic: it stops a client from asking for a million rows.

## step custom-pipe
title: A pipe of your own
kind: code
lang: typescript
check: script
minutes: 5

### concept
A pipe is a class with one method: it gets the raw argument and **returns** what the handler should receive, or **throws**.

```ts
@Injectable()
export class TrimPipe implements PipeTransform<string, string> {
  transform(value: string, metadata: ArgumentMetadata) {
    if (typeof value !== 'string') {
      throw new BadRequestException(`${metadata.data} must be text`);
    }
    return value.trim();
  }
}

@Get(':name')
find(@Param('name', TrimPipe) name: string) {}
```

`metadata` says where the value came from: `type` is `'param'`, `'query'` or `'body'`, and `data` the name in the decorator.

Pass the **class** (`TrimPipe`) and Nest builds it, with injection; pass an instance (`new TrimPipe()`) when it needs options.

A pipe may even load the entity (`@Param('id', JobByIdPipe) job: Job`). That keeps handlers short, but hides a query in the signature, so agree on it in the team first.

### interview
A pipe transforms or validates one argument right before the handler: it returns the new value or throws, normally a BadRequestException. I pass the class when it needs injection and an instance when it needs options. The handler then gets a value that is already the right type.

### task
Job ids look like `JOB-42`. Write `JobIdPipe`:

- it accepts `JOB-<digits>` in any letter case and returns the **number** (`42`);
- anything else answers 400 with the message `id must look like JOB-42`.

Use it in both routes of the controller.

### hints
1. The handler now gets the raw text. The pipe's transform method should return the number that the handler needs, or throw the exception that means "bad request".
2. Match the whole text, from start to end, ignoring case, with a group around the digits. No match: throw a BadRequestException with the message. Otherwise return the group as a number. Then add the pipe class as the second argument of each Param decorator.

### why
Both handlers receive a number, and neither of them checks anything. A bad id is refused before the handler runs, with the same message everywhere.
