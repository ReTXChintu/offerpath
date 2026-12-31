---
id: http
title: An HTTP API with net/http
order: 13
minutes: 30
interviewWeight: 3
topics: [go, golang, net/http, json, rest api, middleware]
---

## step get-job
title: Routes and JSON
kind: code
lang: go
check: lib
minutes: 10

### concept
Many Go APIs use no framework. The standard library has a production server, and since Go 1.22 its router knows methods and path parameters:

```go
mux := http.NewServeMux()
mux.HandleFunc("GET /users/{id}", func(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")          // always a string
	…
})
http.ListenAndServe("127.0.0.1:8080", mux)
```

A path that matches with another method gets a `405` by itself. Each request runs in **its own goroutine**, so a slow handler blocks nobody, and shared data needs a lock.

**JSON** goes through struct tags:

```go
type User struct {
	ID      int       `json:"id"`
	Email   string    `json:"email,omitempty"`   // left out when empty
	Joined  time.Time `json:"joined,omitzero"`   // left out when it is the zero value
	secret  string                               // small letter: never in the JSON
}
json.NewEncoder(w).Encode(user)
```

`encoding/json` sees **exported fields only**. If a field is missing in your JSON, look at its first letter. Fields that must stay inside get `json:"-"`.

**The order when you write a response matters**: headers first, then `w.WriteHeader(status)`, then the body. The first byte of the body sends a `200` and the headers, if you didn't send a status before. Later changes are ignored.

And unlike Express with `return res.status(404)…`, `http.Error(w, …)` doesn't end your function: write `return` after it.

### interview
I'd start with net/http: since 1.22 ServeMux has methods and path parameters, and I add chi or similar only when I need more. Every request has its own goroutine. JSON mapping is done with struct tags and works on exported fields only. I set headers, then the status, then write the body, and return after an error response.

### task
Write `NewHandler(find)` for one route, `GET /jobs/{id}`:

- **200** with the job as JSON: the keys `id`, `title`, and `city` only when there is one. `Notes` never leaves the server;
- the header `Content-Type: application/json`;
- **400** when the id isn't a number, **404** when `find` gives `false`.

### hints
1. The router in the standard library takes the method and a placeholder in one pattern. The request then gives you the placeholder's value as text.
2. The JSON names stand in tags behind the fields. One option leaves out an empty value, and one tag hides a field completely.
3. Turning text into a number gives an error too. After each error answer the handler must return. The content type has to be set before anything is written.

## step create-job
title: Read a body you can't trust
kind: code
lang: go
check: lib
minutes: 10

### concept
Decoding is one line, and that line trusts everybody:

```go
var in NewJob
err := json.NewDecoder(r.Body).Decode(&in)
```

What is missing:

- **Size.** The body can be gigabytes. `r.Body = http.MaxBytesReader(w, r.Body, 1<<20)` stops at 1 MB: reading past it gives a `*http.MaxBytesError`, and the right answer is `413`.
- **Typos.** Unknown keys are ignored silently: `{"titel": "…"}` is an empty title. `dec.DisallowUnknownFields()` refuses them.
- **Missing or zero?** After decoding, a missing number is `0`. When you must tell the difference, use a pointer field: `Salary *int` stays `nil` when the key isn't there.
- **Meaning.** The types are right, the values may not be. There is no zod here: you write the checks, or use a library such as `validator`.

A usual mapping: body can't be read as JSON of this shape → `400`; readable but wrong values → `422` (some teams use 400 for both); too large → `413`.

You check the error's type with `errors.As`, as in the errors lesson.

### interview
I limit the body with MaxBytesReader, decode into a struct made for the input, refuse unknown fields if the API is strict, and validate the values myself or with a library. Zero and missing look the same after decoding, so optional fields that need the difference are pointers. The database model is a separate struct, so a client can't set fields it shouldn't.

### task
Finish the handler for `POST /jobs`. The body is `{"title": "…", "salary": 12}`, with `salary` optional.

| Case | Answer |
|---|---|
| more than `maxBody` bytes | 413 |
| no JSON, a wrong type, or an unknown key | 400 |
| title empty after trimming, or a salary that is given and not above 0 | 422 |
| fine | 201, header `Location: /jobs/<id>`; `save` gets the trimmed title and the salary (`nil` when not given) |

`save` is called only in the last case.

### hints
1. There is a reader for limited bodies in net/http. Put it in place of the request's body before you decode.
2. The decoder has a switch for unknown keys. Its error for a body that is too large has a type of its own, so look for that before you answer 400.
3. A pointer to a number tells "not given" from zero. Set the Location header before you write the status.

## step middleware
title: Middleware is a function around a handler
kind: code
lang: go
check: lib
minutes: 10

### concept
`http.Handler` is an interface with one method, `ServeHTTP(w, r)`. A middleware takes a handler and returns another one around it:

```go
func Timed(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		start := time.Now()
		next.ServeHTTP(w, r)               // Express: next()
		log.Println(r.URL.Path, time.Since(start))
	})
}

handler := Recovered(Timed(mux))           // the outermost runs first
```

There is no `app.use`: you nest the calls. Unlike Express, `next.ServeHTTP` returns when the inner handler is **done**, so what comes after it runs after the response. For a value that belongs to the request, such as the user, pass on `r.WithContext(context.WithValue(…))`.

**The response writer doesn't tell you the status.** To log it, hand the inner handler a writer of your own that remembers. Embedding does the rest:

```go
type recorder struct {
	http.ResponseWriter      // all methods are lent…
	status int
}
func (r *recorder) WriteHeader(code int) {   // …except this one
	r.status = code
	r.ResponseWriter.WriteHeader(code)
}
```

Mind that a handler may never call `WriteHeader`; then the status is 200.

**Set timeouts on a real server.** The default is none: `&http.Server{ReadHeaderTimeout: 5*time.Second, …}`. `http.DefaultClient` has none either, and you must close `res.Body` after a request, or the connection is lost.

### interview
Middleware in Go is a function from http.Handler to http.Handler; I compose logging, recovery, auth and request ids by nesting. To see the status I wrap the ResponseWriter. net/http already recovers a panic per request so the server survives, but the client just gets a dropped connection, so I add my own recovery that logs and answers 500. And I always set server and client timeouts.

### task
- `Logged(log, next)` calls `log` once per request, **after** it was handled, with `"METHOD /path STATUS"`, for example `"GET /jobs 404"`. A handler that never sets a status has answered 200.
- `Recovered(next)` answers **500** when the inner handler panics, and lets nothing escape.
- With `Logged(log, Recovered(h))`, a panic is logged as `500`.

### hints
1. You need a writer that remembers the status, with a sensible value from the start.
2. Only the inner handler gets your writer. Everything that isn't about the status can go straight to the embedded one.
3. Recovering works as in the errors lesson: a deferred function, placed before the inner handler is called.
