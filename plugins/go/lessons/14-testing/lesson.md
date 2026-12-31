---
id: testing
title: Tests with the standard library
order: 14
minutes: 22
interviewWeight: 3
topics: [go, golang, testing, table-driven tests, httptest]
---

## step table-tests
title: A table of cases
kind: code
lang: go
check: lib
minutes: 11

### concept
Tests need no framework. They stand next to the code in a file that ends in `_test.go`, and `go test ./...` finds every function called `TestXxx`:

```go
func TestAbs(t *testing.T) {
	if got := Abs(-3); got != 3 {
		t.Errorf("Abs(-3) = %d, want 3", got)
	}
}
```

There is no `expect`. You compare with `if` and report. `t.Errorf` marks the test as failed **and goes on**; `t.Fatalf` ends it, for when the rest makes no sense.

The Go style is the **table-driven test**: the cases are data, and one loop runs them, each as a **subtest**:

```go
tests := []struct {
	name string
	in   int
	want int
}{
	{"negative", -3, 3},
	{"zero", 0, 0},
}
for _, tt := range tests {
	t.Run(tt.name, func(t *testing.T) {
		if got := Abs(tt.in); got != tt.want {
			t.Errorf("Abs(%d) = %d, want %d", tt.in, got, tt.want)
		}
	})
}
```

A new case is one line, and a failure names it: `TestAbs/negative`.

What to know besides: `go test -run TestAbs/zero` runs one case, `-race` switches the race detector on, `-cover` shows coverage, `t.Cleanup` is `afterEach`, `t.Helper()` makes a helper's failures point at the caller. Fakes are small structs behind an interface. `testing/synctest` gives a virtual clock for code that waits; it is what this lab uses for its own checks.

### interview
I write table-driven tests: a slice of cases and one loop with t.Run, so each case is a named subtest and adding one is a line. Errorf continues, Fatalf stops the test. The standard library covers it, with cmp.Diff or testify if a project uses them. I put the interesting effort into the borders: zero, limits and errors.

### task
`Fee` is finished and correct. **You write its test**, in `fee_test.go`. The rules:

- a total below 0 is an error;
- a total of 500 or more is delivered free, also express;
- below that: 40 in a city, 80 elsewhere, and express costs twice as much.

Write a table with a **subtest per case** (at least five). The checks run your test on the correct `Fee`, where it must pass, and then on wrong versions, which it must catch.

### hints
1. Think about how someone could get each rule slightly wrong, above all at the limit. Each such mistake needs a case that gives another result.
2. For the error, add a column to the table that says whether one is expected, and compare it with whether you got one.
3. Combine the rules: what about express and a large total?

## step http-test
title: Test a handler without a network
kind: code
lang: go
check: lib
minutes: 11

### concept
Package `net/http/httptest` is Go's supertest. For a single handler, no server and no port are needed:

```go
req := httptest.NewRequest("GET", "/quota", nil)
req.Header.Set("X-User", "asha")
rec := httptest.NewRecorder()          // a ResponseWriter that remembers

handler.ServeHTTP(rec, req)

if rec.Code != http.StatusOK { … }
rec.Body.String()                      // what was written
rec.Result().Header.Get("Content-Type")  // the headers as they were sent
```

`httptest.NewServer(handler)` starts a real server on a free port of this computer, for testing a client or the whole chain. Close it at the end.

What to test on a handler: the status, the part of the body that matters, the header a client relies on, and what it **did** (was the job saved? once?). Compare decoded JSON, not the text: the text breaks when somebody adds a field.

A test that never fails is worth nothing. The checks here work like *mutation testing*: they put a bug into the code and look whether your test turns red. You can do the same by hand. Break the code, see red, repair it.

### interview
For handlers I use httptest.NewRequest and a ResponseRecorder and call ServeHTTP directly, which is fast and needs no port. With httptest.NewServer I test clients and middleware end to end. Dependencies come in as interfaces or functions, so the test passes a fake. I check status, headers and decoded JSON, and I make sure that the test can fail.

### task
`Quota` is finished: `POST /quota` uses up one of a user's calls and answers with how many are left.

- no `X-User` header → `401`, and nothing is used up;
- calls left → `200`, `Content-Type: application/json`, and `{"left": n}`;
- none left → `429` with the header `Retry-After: 60`.

Write the tests in `quota_test.go`: one or several `TestXxx` functions. They must pass on the correct handler and catch the wrong versions.

### hints
1. Make a new handler in each test, so that the calls used in one test don't show in another.
2. For the count, send two requests with the same user to one handler, and compare both answers.
3. "Nothing is used up" can be tested too: send a request without the header first, then a good one, and see what is left. Read headers from the recorder's result.
