---
id: spring-data-jpa
title: "Spring Data JPA: entities, N+1 and transactions"
order: 14
minutes: 26
interviewWeight: 3
topics: [jpa, hibernate, spring data jpa, entity, repository, n+1, lazy loading, fetch join, entitygraph, transactional, persistence context, dirty checking]
---

## concept
**JPA** is the standard for object-relational mapping in Java, **Hibernate** the library that does it, and **Spring Data JPA** writes the repositories on top. In your terms: Hibernate is the ORM, and Spring Data gives you the ready-made `findAll` and `save`. The steps use H2, a database in memory; the checks see each SQL statement Hibernate sends.

## step entities
title: An entity and its repository
kind: code
lang: java
check: lib
minutes: 8

### concept
```java
@Entity
class Book {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)    // the database gives the id
    private Long id;

    @Column(nullable = false, length = 200)
    private String title;

    @Enumerated(EnumType.STRING)                           // "LENT", not 1
    private Status status = Status.FREE;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)   // the column author_id
    private Author author;

    protected Book() {}                                    // Hibernate needs a constructor without arguments
}
```

Two defaults to know by heart:

- `@Enumerated` alone stores the **position** (0, 1, 2). Whoever puts a new constant in the middle changes the meaning of all rows. Use `EnumType.STRING`.
- `@ManyToOne` and `@OneToOne` are **EAGER** by default: each loaded book brings its author, needed or not. Make them `LAZY`. (`@OneToMany` is lazy already.)

A repository is only an interface. Spring makes the class, and even writes queries from method names:

```java
interface BookRepository extends JpaRepository<Book, Long> {
    List<Book> findByStatusOrderByTitle(Status status);
    long countByAuthorName(String name);                          // goes through the relation
    @Query("select b from Book b where lower(b.title) like lower(concat('%', :word, '%'))")
    List<Book> search(@Param("word") String word);                // JPQL: classes and fields, not tables
}
```

A wrong name in such a method stops the application at the start, not at the first call.

In a real project the tables come from **Flyway** or Liquibase migrations, and `spring.jpa.hibernate.ddl-auto` is `validate`. Here Hibernate creates them.

### interview
An entity is a class mapped to a table; it needs an id and a no-argument constructor, so a record can't be one. I map enums as strings and set to-one relations to lazy, because they're eager by default. Spring Data generates the repository, with queries derived from method names or written in JPQL. Its parameters are bound, so there is no SQL injection. The schema belongs in Flyway migrations, not in ddl-auto update.

### task
Finish the entity `Job` and its repository (`Company` is given):

1. `title`: required, at most 200 characters. `status`: required and stored as **text**.
2. `company`: many jobs belong to one company; required, and loaded **lazily**.
3. `findByStatusOrderByTitle(Status)`, `countByCompanyName(String)`, and `search(String word)`: the jobs with this word in the title, in any case, ordered by title.

### hints
1. The application doesn't start yet: Hibernate doesn't know what to do with a field of another entity's type. Which annotation says "many of these belong to one of those"?
2. Column rules go in the column annotation. The enum needs an annotation of its own, with the type you want.
3. The first two repository methods need nothing but the right name and types. The third can be a query in JPQL, or a longer method name with Containing, IgnoreCase and OrderBy in it; then search can be a default method that calls it.

## step n-plus-one
title: The N+1 problem
kind: code
lang: java
check: lib
minutes: 7

### concept
```java
for (Book b : books.findAll())              // 1 query
    print(b.getAuthor().getName());         // and 1 more for each new author
```

100 books by 100 authors are 101 round trips to the database. With ten rows on your laptop nobody notices; in production the page takes seconds. `EAGER` doesn't help: `findAll` then makes the same extra queries by itself.

Ways out, for this **one** use case:

- **fetch join** in JPQL: `select b from Book b join fetch b.author`: one query, the relation filled;
- **`@EntityGraph(attributePaths = "author")`** on a repository method: the same, without JPQL;
- a **projection**: select only what you need, straight into a record: `select new app.BookView(b.title, a.name) from Book b join b.author a`. Best for lists that are only read;
- `hibernate.default_batch_fetch_size=50`: loads the missing ones 50 at a time, a good safety net.

A fetch join over a **collection** multiplies the rows, and together with paging Hibernate reads everything and cuts the page in memory (it logs a warning). For that use two queries or batch fetching.

To see it, log the SQL (`logging.level.org.hibernate.SQL=debug`) or count statements in a test.

### interview
N+1 means one query for a list and then one more per row for a lazy relation. I find it in the SQL log or with a test that counts statements. I fix it per use case, with a fetch join, an EntityGraph or a DTO projection, and leave the relation lazy in the mapping. Eager isn't a fix, since a JPQL query still triggers extra selects. Fetch-joining a collection together with paging is a trap, because Hibernate pages in memory.

### task
`JobListService.list()` returns a `JobRow(title, company, skills)` for every job, ordered by title, where `skills` is the **number** of skills. For 30 jobs it sends 61 statements.

Change the repository and the service, so that it takes **at most 3 statements**, however many jobs there are. The result must stay the same, jobs without skills included.

### hints
1. Two relations are touched for each row: the company, and the collection of skills. Look at them one at a time.
2. The company is easy: one fetch join, or an entity graph on the method the service calls.
3. For a number you don't need the skills themselves. A query can count them: JPQL has size(...) for a collection, and it can build the row record directly.
4. If you join the skills instead, use a left join, or the jobs without skills disappear.

## step lazy-loading
title: "Predict: lazy after the transaction"
kind: predict
minutes: 4
answer: 2

### concept
Entities live in a **persistence context** (Hibernate's session). It belongs to the transaction. While it is open,

- it keeps each entity once (the **first-level cache**): two `findById(7)` give the same object, with one query;
- it notices changes to its entities and writes them at the commit, without a `save` (**dirty checking**);
- a **lazy** relation is a stand-in (proxy) that loads itself at the first use.

After the transaction the entities are **detached**: all that is gone.

Spring Boot leaves the session open until the web response is written (`spring.jpa.open-in-view=true`, with a warning at the start). That hides the problem, runs queries while the JSON is written, and holds a connection for the whole request. Many teams turn it off.

### interview
A lazy relation is a proxy that needs an open session. If I touch it after the transaction has ended, I get a LazyInitializationException. The cure is to load what I need inside the transaction, with a fetch join or by mapping to a DTO in the service. I turn open-in-view off, since it hides N+1 queries in the serialization and holds a connection during the whole request.

### task
`spring.jpa.open-in-view` is `false`, and `Job.company` is lazy. What does `show()` do?

```java
@Service
class JobService {
    @Transactional(readOnly = true)
    Job find(long id) { return jobs.findById(id).orElseThrow(); }
}

@RestController
class JobController {
    @GetMapping("/jobs/{id}/company")
    String show(@PathVariable long id) {
        Job job = service.find(id);
        return job.getCompany().getName();
    }
}
```

### choices
1. It returns the name, after a second query
2. It throws a NullPointerException, because the company was not loaded
3. It throws a LazyInitializationException
4. It returns the name without another query, because Hibernate joined the company

### why
`find` ends the transaction, so the session is closed when the controller gets the job. `getCompany()` still gives a proxy, not null, but `getName()` has to load it and there is no session any more. Return a DTO from the service, or fetch the company there.

## step transactions
title: "@Transactional and its two traps"
kind: code
lang: java
check: lib
minutes: 8

### concept
```java
@Transactional
public void move(long from, long to) { … }     // all of it, or nothing
```

It works through a **proxy**: other beans don't get your object but a wrapper around it, which begins a transaction, calls your method, and commits or rolls back. Both famous traps follow from that:

1. **Self-invocation.** `this.move(1, 2)`, or just `move(1, 2)`, from another method of the same class goes to the object directly, not through the wrapper. The annotation is **silently ignored**. Put the method in another bean (or use a `TransactionTemplate`). `private` methods can't be wrapped either.
2. **Checked exceptions commit.** By default only a `RuntimeException` or an `Error` rolls back. For others say `@Transactional(rollbackFor = Exception.class)`.

And a third: if you catch the exception **inside** the method, the wrapper sees none, and commits.

**Propagation**: the default `REQUIRED` joins a running transaction or starts one; `REQUIRES_NEW` pauses it and starts its own. `readOnly = true` saves Hibernate the search for changes.

Without any `@Transactional` each repository call is a transaction of its own, so a failure in the middle leaves half of the work done.

### interview
Transactional works through a proxy that opens, commits or rolls back around the call. So calling an annotated method from the same class bypasses it, and I move the method to another bean. Rollback happens by default only for unchecked exceptions; for checked ones I set rollbackFor. The annotation belongs on the service method that is one unit of work, and I keep remote calls out of it, because it holds a database connection.

### task
`HiringService.hireAll(ids)` hires several candidates and returns how many succeeded. For each one, three things belong together: the candidate becomes hired, the job is closed, and the letter goes out. When `letters.send(...)` fails with the **checked** `LetterException`, the first two must be undone, while the **other** candidates stay hired.

Today a failed candidate stays marked as hired, although `hire` has `@Transactional`. Repair it. You may add a class; `hireAll(List<Long>)` stays in `HiringService`.

### hints
1. There are two reasons why nothing is rolled back, one for each trap. Repairing only one changes nothing you can see.
2. hireAll calls hire on its own object. Where must hire live, so that the call goes through a proxy?
3. The exception is a checked one. Tell the annotation that it counts as well.
4. Leave hireAll without a transaction: one around all of them would undo the good ones too.
