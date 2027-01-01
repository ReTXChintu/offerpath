---
id: project
title: "Project: a job tracker API"
order: 17
minutes: 40
interviewWeight: 3
project: true
topics: [spring boot, rest api, jpa, transactional, validation, problem details, webmvctest, mockmvc, project]
---

## concept
One small service, built the way a team would build it, in three layers: the **rules** in the entity and the service, the **web** layer on top, and **tests** that you write. Each step starts from a finished version of the step before, so you can do them on different days.

An application moves through these states:

```text
SAVED ──▶ APPLIED ──▶ INTERVIEW ──▶ OFFER
              │            │
              └──▶ REJECTED ◀──┘
```

## step service
title: "The rules: entity and service"
kind: code
lang: java
check: lib
minutes: 14

### concept
Where does a rule belong? What concerns **one** object goes into that object: an application knows where it may move from its state. An entity with only getters and setters leaves its rules spread over the services (an **anemic** model), and sooner or later one of them is forgotten.

What needs **other** objects, such as "no second application for the same job", belongs in the service. The service method is also the unit of work, so `@Transactional` stands there.

A managed entity needs no `save` after a change: at the commit Hibernate compares it with what it loaded and writes the difference.

The check for duplicates in the service gives a friendly message, but two requests at the same moment can both pass it. In a real system a **unique index** in the database is what guarantees it. And two people who change the same row at once need **optimistic locking**: a `@Version` field, so the second commit fails instead of overwriting the first.

### interview
In my job tracker the state machine is in the domain: the entity decides whether a move is allowed and throws a domain exception. The service is the transaction boundary, loads the entity, calls it, and relies on dirty checking for the update. It checks for duplicates to give a clear error, and a unique index would guard against two requests at once. With concurrent edits I'd add a Version field for optimistic locking.

### task
1. `Status.canMoveTo(next)` follows the drawing above. OFFER and REJECTED are final.
2. `JobApplication.moveTo(next, today)` changes the status, or throws an `IllegalMove`. A move to APPLIED also stores `today` in `appliedOn`.
3. `TrackerService.add(company, title)` saves a new application with the status SAVED. If there is already one for the same company and title (ignoring case) that is **not** REJECTED, it throws a `DuplicateApplication`.
4. `TrackerService.move(id, next)` loads the application, or throws an `ApplicationNotFound`, moves it with today's date from the `Clock`, and returns it. The change must be in the database afterwards.

### hints
1. For the state machine, a switch over this status can return the set of states that come next. With all constants covered it needs no default.
2. In moveTo, ask first and change afterwards: when the exception flies, nothing may have changed yet.
3. The repository can answer the duplicate question by its method name alone: exists, by company and title, each ignoring case, and status not.
4. If the move isn't stored, the entity was no longer managed when you changed it. What keeps it managed for the whole method?

## step api
title: "The web layer"
kind: code
lang: java
check: lib
minutes: 14

### concept
The controller speaks **DTOs**. If it returned the entity, every rename in the database would change your public API, lazy relations would load while the JSON is written, and a new internal column would be public by accident.

**Paging**: never return "all". Spring Data takes a `Pageable`:

```java
Page<Book> page = books.findAll(PageRequest.of(0, 20, Sort.by("title")));
page.getContent();          // the 20 entities
page.getTotalElements();    // from a second query, a count
```

`OFFSET` paging gets slow on far pages, because the database walks over all rows before; for long lists use **keyset** paging ("after id 1234").

Limit the page size, or somebody asks for a million rows. Constraints work on simple parameters too: `@RequestParam @Max(50) int size`. Spring then throws a `HandlerMethodValidationException`, and `ResponseEntityExceptionHandler` turns it into a 400.

A change of state is not a full update, so it gets an address of its own: `PATCH /applications/7/status`.

### interview
The controller validates the input, calls one service method and maps the result to a DTO; entities never leave the service layer's side of the API. Lists are paged with a capped size, and a total only if the client needs it, since the count costs a query. Domain exceptions become 404 and 409 in one advice class with ProblemDetail. For far pages I'd switch from offset to keyset paging.

### task
The service of the last step is given. Write the web layer:

- `POST /applications` with `company` and `title` (both not blank): 201, a `Location` header, and the view as the body
- `PATCH /applications/{id}/status` with `{"status": "APPLIED"}`: 200 and the view. A missing status is a 400.
- `GET /applications?status=&page=&size=`: a `PageView` with the `items` (newest first) and the `total`. `status` is optional, `page` is 0 by default, `size` is 20 by default and 1 to 50, otherwise 400.
- Problems: `ApplicationNotFound` → 404, `DuplicateApplication` and `IllegalMove` → 409, each with the exception's message as the `detail`

The view has `id`, `company`, `title`, `status` and `appliedOn`, and nothing else.

### hints
1. Write one method that turns an entity into the view, and use it in all three places.
2. The service's page method takes the status (or null) and a Pageable. A PageRequest needs the page, the size and a Sort; the newest has the highest id.
3. Page has a map method, so the items can become views before you read the content.
4. One handler method can take care of two exception types: its annotation takes a list.
5. For the 400s you need no code of your own, apart from the annotations and the base class of the advice.

## step tests
title: "Your tests, with MockMvc"
kind: code
lang: java
check: lib
minutes: 12

### concept
Spring can start only a **slice** of the application for a test:

| Annotation | Starts | For |
|---|---|---|
| none, plain JUnit | nothing | rules and services: fast, so most of your tests |
| `@WebMvcTest(X.class)` | the web layer with this controller | addresses, statuses, JSON, validation |
| `@DataJpaTest` | JPA and a database | queries; each test is rolled back |
| `@SpringBootTest` | everything | a few tests of the whole path |

In a slice the service doesn't exist, so you put a mock into the context with **`@MockitoBean`** (before Spring Boot 3.4: `@MockBean`). **MockMvc** sends requests to the DispatcherServlet without a network:

```java
mvc.perform(post("/books").contentType(MediaType.APPLICATION_JSON).content("""
        {"title": "Dune"}"""))
   .andExpect(status().isCreated())
   .andExpect(header().string("Location", "/books/7"))
   .andExpect(jsonPath("$.title").value("Dune"));
```

Spring keeps a started context and uses it again for all test classes with the same setup. Every other combination of `@MockitoBean`s means a new start, and that is why test suites become slow.

For the database, many teams use **Testcontainers** instead of H2: a real PostgreSQL in Docker, since H2 accepts and refuses other things.

### interview
Most of my tests are plain JUnit tests without Spring. For controllers I use WebMvcTest with MockMvc and MockitoBean, and check status, JSON, validation and the error mapping. Repositories I test with DataJpaTest, preferably on a real PostgreSQL in Testcontainers, because H2 behaves differently. A few SpringBootTests cover the whole path. I keep the test configurations alike, so Spring can reuse its cached context.

### task
Write tests for the given `TrackerController`, with `TrackerService` as a mock, and catch the **5 planted bugs**. The controller has two addresses:

- `POST /applications`: 201, `Location: /applications/<id>`, the view with `company`, `title`, `status`; a blank `title` or `company` is a 400, and then the service is **not** called
- `PATCH /applications/{id}/status`: 200 with the new `status`; `ApplicationNotFound` → 404; `IllegalMove` → 409

An application for the mock's answer: `new Application(7, "Acme", "Java Developer", Status.SAVED)`.

### hints
1. Stub the service first, then send the request, then check the status and the fields that matter.
2. For the blank title and the blank company write one test each: a test with both blank passes although one rule is missing.
3. A mock can throw as well: thenThrow with a new exception of the kind you want.
4. After a 400, verify that the service was never asked.
