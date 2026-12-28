---
id: testing
title: "Testing: xUnit, Moq and integration tests"
order: 14
minutes: 21
interviewWeight: 3
topics: [xunit, unit testing, fact, theory, inlinedata, moq, mocking, verify, integration testing, webapplicationfactory, nunit, tdd]
---

## concept
In these steps **you write the tests**. The checks run them twice: on the correct code (they must all pass) and on copies with a hidden bug each (a "mutant": at least one of your tests must fail). A test that can't catch bugs is no test.

## step xunit-theory
title: Facts, theories and Assert.Throws
kind: code
lang: csharp
check: lib
minutes: 7

### concept
**xUnit** is the most used test framework in .NET (NUnit and MSTest are the others). Compared with Jest:

| Jest | xUnit |
|---|---|
| `test('adds', () => ...)` | `[Fact] public void Adds() { ... }` |
| `test.each([[1, 2, 3]])(...)` | `[Theory]` + `[InlineData(1, 2, 3)]` and method parameters |
| `expect(x).toBe(3)` | `Assert.Equal(3, x)` (expected first) |
| `expect(() => f()).toThrow()` | `Assert.Throws<FormatException>(() => f())` |
| `beforeEach` | the test class's constructor (xUnit makes a new instance per test) |

Name tests by **method, case and result**, and keep the **Arrange, Act, Assert** shape. Attribute values must be constants, so a `decimal` can't go in `[InlineData]`: pass a `double` and cast, or use `[MemberData]`.

The code under test:

```csharp
public static class SalaryParser
{
    // "12 LPA" / "12.5 lpa" (lakhs per annum, 1 lakh = 100,000), "50,000/month" (times 12),
    // "₹1,200,000" (already yearly). Empty, unknown or negative input: FormatException.
    public static decimal ParseAnnual(string text)
    {
        if (string.IsNullOrWhiteSpace(text)) throw new FormatException("Salary is empty");
        var t = text.Trim().ToLowerInvariant().Replace(",", "").Replace("₹", "").Trim();
        if (t.EndsWith("lpa")) return Number(t[..^3], text) * 100_000m;
        if (t.EndsWith("/month")) return Number(t[..^6], text) * 12;
        return Number(t, text);
    }

    public static bool IsWithinBudget(string text, decimal maxAnnual) => ParseAnnual(text) <= maxAnnual;
    // Number(...) parses the digits and throws FormatException for text or a negative number.
}
```

### interview
I write unit tests with xUnit: Fact for a single case and Theory with InlineData for the same rule over several inputs, which covers edge cases cheaply. I follow arrange, act, assert, name tests after the behaviour, and test boundaries like exactly at the limit, plus the error paths with Assert.Throws. xUnit creates a new instance per test, so the constructor is the setup and tests stay independent.

### task
Write tests for `SalaryParser` that pass on the correct code and catch all **6 hidden bugs**. Cover:

- `"12 LPA"`, `"12.5 lpa"` (upper **and** lower case), `"50,000/month"` (commas), `"₹1,200,000"`;
- empty or blank text, unknown text and a negative number → `FormatException`;
- `IsWithinBudget` below, **exactly at**, and above the budget.

Use at least one `[Theory]` with `[InlineData]`, and `Assert.Throws`.

### hints
1. One theory can take the text and the expected yearly amount as parameters; pass the amount as a double and cast it to decimal inside the test.
2. A second theory with one string parameter can feed every bad input to Assert.Throws for FormatException.
3. For the budget, use a theory with the text and the expected bool, and include a salary that is exactly the budget.

## step moq
title: Mocks with Moq
kind: code
lang: csharp
check: lib
minutes: 7

### concept
A unit test replaces a class's dependencies with **mocks**, like `jest.fn()`. With **Moq**:

```csharp
var repo = new Mock<IOrderRepository>();
repo.Setup(r => r.Find(7)).Returns(new Order(7));        // stub a return value
var service = new OrderService(repo.Object);              // .Object is the fake

service.Cancel(7);

repo.Verify(r => r.Save(It.Is<Order>(o => o.Id == 7)), Times.Once());   // it was called once
repo.Verify(r => r.Delete(It.IsAny<int>()), Times.Never());             // and this never
```

A **stub** gives answers (`Setup`); a **mock** checks calls (`Verify`). Proving that something did **not** happen (no email for a closed job) is as important as proving it did. NSubstitute is the other popular library (`Substitute.For<T>()`, `Received()`).

The code under test (`IJobRepository`, `IEmailSender` and `IClock` are interfaces; `ApplyResult` is `Success`, `Closed` or `Duplicate`):

```csharp
public ApplyResult Apply(int jobId, string candidateEmail)
{
    var job = _repo.GetJob(jobId) ?? throw new KeyNotFoundException($"Job {jobId} not found");
    var today = _clock.Today;
    if (job.ClosingDate < today) return ApplyResult.Closed;          // open until the end of the closing day
    if (_repo.HasApplied(jobId, candidateEmail)) return ApplyResult.Duplicate;
    _repo.Save(new Application(jobId, candidateEmail, today));
    _email.Send(candidateEmail, $"Applied: {job.Title}");
    return ApplyResult.Success;
}
```

### interview
I mock a class's dependencies through their interfaces with Moq: Setup stubs the answers and Verify checks the interactions, including Times.Never for things that must not happen, like sending an email on a failed path. I mock only what crosses a boundary, such as repositories, email and the clock, and keep real logic real, so the tests don't just repeat the implementation.

### task
Test `ApplicationService.Apply` with Moq and cover each path:

- the job doesn't exist → `KeyNotFoundException`;
- the job closed **yesterday** → `Closed`, nothing saved, **no email**;
- the job closes **today** → still open (`Success`);
- already applied → `Duplicate`, nothing saved, no email;
- success → saved once (with the right job id and email) and **exactly one** email with the subject `"Applied: <title>"`.

The 6 hidden bugs include an email sent twice, a missing save and an off-by-one on the closing date.

### hints
1. A small helper that builds the service with a closing date and an already-applied flag, and returns the service and its mocks, keeps each test short.
2. Stub the clock's Today with a fixed date, and the repository's GetJob and HasApplied.
3. Verify Save and Send with Times.Once on the success path and Times.Never on the closed and duplicate paths; It.IsAny matches any argument.

## step integration-tests
title: Integration tests with WebApplicationFactory
kind: code
lang: csharp
check: lib
minutes: 7

### concept
An **integration test** starts the real app in memory and sends real HTTP requests, like supertest with Express. `WebApplicationFactory<Program>` (package `Microsoft.AspNetCore.Mvc.Testing`) does it:

```csharp
public class ApiTests(WebApplicationFactory<Program> factory) : IClassFixture<WebApplicationFactory<Program>>
{
    [Fact]
    public async Task Health_IsOk()
    {
        var client = factory.CreateClient();
        var response = await client.GetAsync("/health");
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }
}
```

`IClassFixture` shares one app for the class's tests, so tests must not depend on each other's data: read the id the API returns instead of assuming it is 1. `PostAsJsonAsync` and `ReadFromJsonAsync<T>` (`System.Net.Http.Json`) send and read JSON; `response.Headers.Location` is the `Location` header. `WithWebHostBuilder(b => b.ConfigureServices(...))` swaps services, such as a test database.

The API under test: `POST /api/jobs` (`{ title, company }`; an empty title is a 400, otherwise 201 with `Location: /api/jobs/{id}` and the job), `GET /api/jobs/{id}` (200 or 404) and `DELETE /api/jobs/{id}` (204 or 404).

### interview
For integration tests I use WebApplicationFactory, which hosts the real app in memory with the real pipeline, routing, validation and serialisation, and gives me an HttpClient. I share it with IClassFixture, override services such as the database with WithWebHostBuilder, and write tests that don't depend on each other's data. They catch wiring bugs that unit tests with mocks can't.

### task
Write integration tests that catch **6 hidden bugs**:

- `POST /api/jobs` → `201 Created` with a `Location` header, and the returned job has the right title **and company**;
- `POST` with an empty title `""` → `400`;
- `GET /api/jobs/{id}` of the created job → 200; of a missing id → `404`;
- `DELETE` → `204`, and a `GET` afterwards → `404`.

Use the `Location` header or the returned `id`; don't assume the id is 1.

### hints
1. A private helper that posts a job and reads the created Job back from the response saves repeating it in each test.
2. Compare the Location header with the path built from the returned id, and check both the title and the company of the returned job.
3. For DELETE, delete the job you just created, then GET the same id and expect NotFound.
