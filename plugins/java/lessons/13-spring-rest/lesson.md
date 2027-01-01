---
id: spring-rest
title: "Spring: REST controllers"
order: 13
minutes: 22
interviewWeight: 3
topics: [spring boot, spring mvc, restcontroller, rest api, validation, bean validation, controlleradvice, problem details, http status, dto]
---

## step controller
title: A REST controller
kind: code
lang: java
check: lib
minutes: 8

### concept
```java
@RestController
@RequestMapping("/books")
class BookController {
    @GetMapping                                   // GET /books?author=rao
    List<Book> list(@RequestParam(required = false) String author) { … }

    @GetMapping("/{id}")                          // GET /books/7
    ResponseEntity<Book> one(@PathVariable long id) {
        return ResponseEntity.of(store.find(id)); // 200 with the body, or 404 for an empty Optional
    }

    @PostMapping
    ResponseEntity<Book> add(@RequestBody NewBook body) {
        Book saved = store.add(body);
        return ResponseEntity.created(URI.create("/books/" + saved.id())).body(saved);   // 201 + Location
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)        // 204
    void remove(@PathVariable long id) { … }
}
```

What you return is written as JSON by **Jackson**; what arrives is read by it into your record. Text in the path or the query is converted to the parameter's type, and `/books/abc` for a `long` is a 400 without any code of yours.

Behind it is one servlet, the **DispatcherServlet**: it receives each request, finds the method for it, converts the arguments, calls it, and writes the result. In front of it runs the chain of servlet **filters** (where security sits); around the controller you can put `HandlerInterceptor`s.

`@RestController` is `@Controller` plus `@ResponseBody`. A plain `@Controller` returns the name of an HTML template.

### interview
A request passes the servlet filters, then the DispatcherServlet picks the controller method, binds path variables, parameters and the JSON body, and Jackson writes the return value. I keep controllers thin: they translate HTTP to a service call and back. I return proper statuses: 201 with a Location header after a create, 204 after a delete, 404 for something missing. The API speaks DTO records, never JPA entities.

### task
Write `JobController` for `/jobs`, on top of the given bean `JobStore`:

- `GET /jobs`: all jobs; with `?company=acme` only those of that company, ignoring case
- `GET /jobs/{id}`: the job, or 404
- `POST /jobs` with `{"title": …, "company": …}`: 201, the saved job as the body, and a `Location` header `/jobs/<id>`
- `DELETE /jobs/{id}`: 204, or 404 when there is no such job

### hints
1. The controller gets the store through its constructor. Give the class the common path, and each method only what comes after it.
2. The query parameter may be missing. Say so in its annotation; it is null then.
3. ResponseEntity can carry a status, headers and a body. For the two cases with a 404 it saves you an if: one of its static methods takes an Optional.
4. The store's remove tells you whether there was something to remove.

## step validation
title: Validate what comes in
kind: code
lang: java
check: lib
minutes: 6

### concept
**Bean Validation** (Jakarta Validation, with Hibernate Validator behind it) puts rules on the fields, as Zod or class-validator do:

```java
record NewBook(
        @NotBlank @Size(max = 200) String title,
        @Positive int pages,
        @Email String contact,                       // null passes!
        @NotEmpty List<@NotBlank String> authors,    // the list and each entry
        @Valid Address address) {}                   // go into the nested object

@PostMapping
Book add(@Valid @RequestBody NewBook body) { … }
```

Without `@Valid` at the parameter, or in front of a nested object, the annotations do **nothing**. With it, a bad body never reaches your method: Spring throws a `MethodArgumentNotValidException` and answers 400.

`@NotNull` refuses null; `@NotEmpty` also `""` and empty lists; `@NotBlank` also `"   "`. All other rules accept `null`, so combine them with one of these.

Another trap: a **primitive** in the DTO, such as `int salary`, can't say "missing". Use `Integer` with `@NotNull` when the difference matters.

### interview
I put constraints on a request record and Valid on the controller parameter; a violation becomes a 400 before my code runs. Nested objects need their own Valid. Most constraints accept null, so a required field also gets NotNull or NotBlank. Validation of the input's form belongs at the edge; business rules, like "this job is closed", stay in the service, and the database constraint is the last line of defence.

### task
Add the rules to `NewJob` and `Contact`, and switch the validation on:

- `title`: not blank, at most 100 characters
- `salary`: must be there, and not negative (0 is fine)
- `skills`: at least one, and no blank ones
- `contact`: may be missing; when it is there, its `email` must be there and be an email address

### hints
1. First find out why the annotations have no effect, even once they are on the record: the controller has to ask for the check.
2. The salary is an object type, so it can be null. You need two rules for it.
3. A rule can stand inside the angle brackets of the list, before String.
4. The nested record is only looked at if its component says so.

## step problem-details
title: One place for errors
kind: code
lang: java
check: lib
minutes: 8

### concept
A service throws exceptions of the **domain** and knows nothing about HTTP. One class turns them into answers:

```java
@RestControllerAdvice
class ApiErrors {
    @ExceptionHandler(BookNotFound.class)
    ProblemDetail notFound(BookNotFound e) {
        ProblemDetail p = ProblemDetail.forStatusAndDetail(HttpStatus.NOT_FOUND, e.getMessage());
        p.setTitle("Book not found");
        return p;                                  // the status comes from the ProblemDetail
    }
}
```

**`ProblemDetail`** is the standard error format (RFC 9457, `application/problem+json`): `type`, `title`, `status`, `detail`, `instance`, and your own fields through `setProperty(name, value)`.

If the class extends **`ResponseEntityExceptionHandler`**, Spring's own errors (validation, a wrong method, broken JSON) come in the same format too, and you override a method such as `handleMethodArgumentNotValid` to add details. Without it, a handler for `Exception` catches those as well, and a client's typing error is reported as a 500.

For everything unexpected: log it with its stack trace, and answer 500 **without** the message. A text like `duplicate key value violates constraint users_email_key` helps an attacker, not the caller.

### interview
Services throw domain exceptions, and one RestControllerAdvice maps them to statuses with ProblemDetail, the RFC 9457 format, so all errors of the API look alike. By extending ResponseEntityExceptionHandler I cover Spring's own exceptions and add the field errors of a failed validation. Unexpected exceptions I log in full and answer with a plain 500, never with internals.

### task
Write the advice class `ApiErrors`:

1. `JobNotFound` → 404, title `Job not found`, detail: the exception's message
2. `JobClosed` → 409, title `Job is closed`, detail: the exception's message
3. A failed validation → 400 as a problem, with a property `errors`: an object from field name to message, for example `{"name": "must not be blank"}`
4. Any other exception → 500, title `Something went wrong`. The exception's message must not be in the answer.
5. Spring's own errors keep their status, although you now handle `Exception`: broken JSON is a 400, a wrong method a 405.

### hints
1. The first two are one short method each. The status, the title and the detail all go into the ProblemDetail you return.
2. For the validation, MethodArgumentNotValidException can give you its binding result, and that has the list of field errors, each with a field and a default message.
3. For the last point there is a base class to extend: ResponseEntityExceptionHandler. It already has a handler for the failed validation, so you override that method; a second handler of your own for it is ambiguous, and the application won't start.
4. The last handler is for Exception. Spring takes the most specific handler, so it doesn't disturb the others.
